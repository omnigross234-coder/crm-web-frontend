"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import ConfirmDialog from "@/components/ConfirmDialog";
import Pagination from "@/components/Pagination";
import {
  formatDateTime,
  isSubmissionReplayable,
  metaApi,
  reasonLabel,
  recoveryHint,
  toMetaError,
  type MetaScope,
  type MetaSubmission,
  type MetaUiError,
  type Paged,
  type SubmissionStatus,
} from "@/lib/meta";
import { Button, Card, Empty, ErrorPanel, Loading, Notice, SubmissionStatusPill, Tabs } from "./MetaUi";

const POLL_MS = 15_000;

const FILTERS: { id: SubmissionStatus; label: string; empty: string }[] = [
  { id: "quarantined", label: "Needs attention", empty: "No leads need attention." },
  { id: "dead_letter", label: "Retries exhausted", empty: "No leads have exhausted their retries." },
  { id: "retrying", label: "In progress", empty: "Nothing is being reprocessed right now." },
  { id: "imported", label: "Imported", empty: "No imported Meta leads yet." },
  { id: "linked_existing", label: "Linked", empty: "No Meta leads were linked to existing CRM leads yet." },
];

interface Props {
  scope: MetaScope;
  clientId?: number | null;
  tenantNames?: Record<number, string>;
  counts?: { quarantined?: number; dead_letter?: number; retrying?: number };
  onChanged?: () => void;
}

type Flash = { tone: "success" | "error" | "warning" | "info"; text: string } | null;

export default function MetaRecoveryPanel({ scope, clientId, tenantNames, counts, onChanged }: Props) {
  const [status, setStatus] = useState<SubmissionStatus>("quarantined");
  const [page, setPage] = useState(1);
  const [list, setList] = useState<Paged<MetaSubmission> | null>(null);
  const [error, setError] = useState<MetaUiError | null>(null);
  const [flash, setFlash] = useState<Flash>(null);
  const [confirm, setConfirm] = useState<MetaSubmission | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  /** Replayed in this view: shown as queued until the backend reports an outcome. */
  const [queued, setQueued] = useState<Set<number>>(new Set());

  const load = useCallback(() => {
    return metaApi
      .submissions(scope, status, page, clientId)
      .then((r) => { setList(r); setError(null); })
      .catch((e) => setError(toMetaError(e)));
  }, [scope, status, page, clientId]);

  useEffect(() => { setList(null); load(); }, [load]);

  // Poll only the "In progress" view (or after a replay), only while visible.
  const shouldPoll = (status === "retrying" && (list?.data.length ?? 0) > 0) || queued.size > 0;
  useEffect(() => {
    if (!shouldPoll) return;
    const t = window.setInterval(() => { if (document.visibilityState === "visible") load(); }, POLL_MS);
    return () => window.clearInterval(t);
  }, [shouldPoll, load]);

  async function replay(s: MetaSubmission) {
    setBusy(s.id);
    setFlash(null);
    try {
      const res = await metaApi.replaySubmission(scope, s.id);
      setList((prev) => (prev ? { ...prev, data: prev.data.map((x) => (x.id === s.id ? res.data : x)) } : prev));
      setQueued((q) => new Set(q).add(s.id));
      setFlash({ tone: "info", text: "Replay queued. It's processed in the background within a few minutes; check “In progress”, “Imported” or “Linked” for the outcome." });
      onChanged?.();
    } catch (e) {
      const err = toMetaError(e);
      setFlash({ tone: err.kind === "conflict" ? "warning" : "error", text: err.message });
      load();
    } finally {
      setBusy(null);
      setConfirm(null);
    }
  }

  const tabs = FILTERS.map((f) => ({ id: f.id, label: f.label, badge: f.id === "quarantined" ? counts?.quarantined : f.id === "dead_letter" ? counts?.dead_letter : undefined }));
  const filter = FILTERS.find((f) => f.id === status)!;

  return (
    <Card
      title="Lead recovery"
      description="Meta leads that couldn't be imported automatically. Only safe details are shown: lead answers are never displayed here."
      actions={<Button variant="secondary" onClick={() => load()}>Refresh</Button>}
    >
      <Tabs label="Lead status" tabs={tabs} value={status} onChange={(id) => { setStatus(id); setPage(1); setQueued(new Set()); }} />
      <div className="mt-4 space-y-4">
        {flash && <Notice tone={flash.tone} onDismiss={() => setFlash(null)}>{flash.text}</Notice>}
        {error ? (
          <ErrorPanel error={error} onRetry={() => load()} />
        ) : list === null ? (
          <Loading label="Loading leads…" />
        ) : list.data.length === 0 ? (
          <Empty title={filter.empty} />
        ) : (
          <>
            <ul className="divide-y divide-border/60" aria-live="polite">
              {list.data.map((s) => {
                const replayable = isSubmissionReplayable(s) && !queued.has(s.id);
                return (
                  <li key={s.id} className="py-4 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <SubmissionStatusPill status={s.status} />
                          {s.quarantine_reason && <span className="text-sm font-medium text-foreground">{reasonLabel(s.quarantine_reason)}</span>}
                        </div>
                        <p className="text-xs text-foreground/70">
                          Meta lead {s.leadgen_id} · Page {s.page_id ?? "—"}
                          {s.form_id && <> · Form {s.form_id}</>}
                          {" "}· {s.channel === "historical_sync" ? "Past-lead import" : "Live delivery"}
                          {scope === "platform" && <> · Account: {s.client_id != null ? tenantNames?.[s.client_id] ?? `#${s.client_id}` : "not assigned (Page unknown)"}</>}
                        </p>
                        <p className="text-xs text-foreground/70">
                          Lead created {formatDateTime(s.meta_created_at)} · Attempts {s.attempts}
                          {s.last_error && <> · Last problem: {s.last_error.category}{s.last_error.code ? ` (${s.last_error.code})` : ""}</>}
                          {s.detail && <> · {s.detail.replace(/^fields:/, "Fields: ").replace(/^missing:/, "Missing: ").replace(/,/g, ", ")}</>}
                        </p>
                        {queued.has(s.id) ? (
                          <p className="text-xs font-medium text-sky-700 dark:text-sky-300">Replay queued, waiting for the result…</p>
                        ) : (
                          recoveryHint(s) && <p className="text-xs text-foreground/80">{recoveryHint(s)}</p>
                        )}
                        {s.lead_id !== null && (
                          <p className="text-xs">
                            {scope === "tenant" ? (
                              <Link href={`/leads/${s.lead_id}`} className="font-semibold text-primary underline underline-offset-2">Open CRM lead</Link>
                            ) : (
                              <span className="text-foreground/70">CRM lead #{s.lead_id}</span>
                            )}
                            {s.answers_purged && <span className="ml-2 text-foreground/65">(original answers removed after the retention period)</span>}
                          </p>
                        )}
                      </div>
                      {replayable && (
                        <Button busy={busy === s.id} onClick={() => setConfirm(s)}>Replay</Button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
            <Pagination page={list.meta.current_page} lastPage={list.meta.last_page} total={list.meta.total} onChange={setPage} />
          </>
        )}
      </div>

      <ConfirmDialog
        open={confirm !== null}
        title="Replay this lead?"
        message={`The lead is fetched from Meta again and processed with the normal rules:\n• a new CRM lead is created, or\n• it is linked to an existing CRM lead with the same phone or email (that lead is never changed), or\n• it is set aside again if the cause isn't fixed.\n\nA lead is never imported twice.${confirm?.quarantine_reason ? `\n\nCurrent reason: ${reasonLabel(confirm.quarantine_reason)}.` : ""}`}
        confirmLabel="Replay lead"
        busy={confirm !== null && busy === confirm.id}
        onConfirm={() => confirm && replay(confirm)}
        onCancel={() => setConfirm(null)}
      />
    </Card>
  );
}
