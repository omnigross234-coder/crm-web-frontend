"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import ConfirmDialog from "@/components/ConfirmDialog";
import Pagination from "@/components/Pagination";
import {
  formatDate,
  formatDateTime,
  isActiveSync,
  isResumableSync,
  latestSyncEndDay,
  MAX_SYNC_RANGE_DAYS,
  metaApi,
  syncEndValue,
  syncNote,
  toMetaError,
  validateSyncRange,
  type MetaForm,
  type MetaPage,
  type MetaScope,
  type MetaSyncRun,
  type MetaUiError,
  type Paged,
} from "@/lib/meta";
import { Button, Card, Empty, ErrorPanel, Field, inputClass, Loading, Notice, SyncStatusPill } from "./MetaUi";

/** Background syncs advance once per cron tick (~1 min); 15 s is plenty. */
const POLL_MS = 15_000;

interface Props {
  scope: MetaScope;
  clientId?: number | null;
  tenantNames?: Record<number, string>;
}

type Flash = { tone: "success" | "error" | "warning"; text: string } | null;

export default function MetaSyncPanel({ scope, clientId, tenantNames }: Props) {
  const [pages, setPages] = useState<MetaPage[] | null>(null);
  const [pagesError, setPagesError] = useState<MetaUiError | null>(null);
  const [formsByPage, setFormsByPage] = useState<Record<number, MetaForm[]>>({});
  const [runs, setRuns] = useState<Paged<MetaSyncRun> | null>(null);
  const [runsError, setRunsError] = useState<MetaUiError | null>(null);
  const [page, setPage] = useState(1);
  const [flash, setFlash] = useState<Flash>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmCancel, setConfirmCancel] = useState<MetaSyncRun | null>(null);

  const loadPages = useCallback(() => {
    setPagesError(null);
    metaApi.pages(scope, clientId).then(setPages).catch((e) => setPagesError(toMetaError(e)));
  }, [scope, clientId]);

  const loadRuns = useCallback(() => {
    return metaApi
      .syncRuns(scope, page, clientId)
      .then((r) => { setRuns(r); setRunsError(null); })
      .catch((e) => setRunsError(toMetaError(e)));
  }, [scope, page, clientId]);

  useEffect(() => { setPages(null); setFormsByPage({}); loadPages(); }, [loadPages]);
  useEffect(() => { loadRuns(); }, [loadRuns]);

  // Bounded polling: only while a run on this page is queued/running, only
  // while the tab is visible, and never after unmount.
  const anyActive = runs?.data.some(isActiveSync) ?? false;
  useEffect(() => {
    if (!anyActive) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") loadRuns();
    }, POLL_MS);
    return () => window.clearInterval(timer);
  }, [anyActive, loadRuns]);

  const loadForms = useCallback(
    (pageId: number) => {
      if (formsByPage[pageId]) return;
      metaApi.forms(scope, pageId).then((r) => setFormsByPage((m) => ({ ...m, [pageId]: r.data }))).catch(() => setFormsByPage((m) => ({ ...m, [pageId]: [] })));
    },
    [scope, formsByPage]
  );

  // Name lookups for the history list (forms resolved lazily per page).
  const pageName = useMemo(() => Object.fromEntries((pages ?? []).map((p) => [p.id, p.name ?? `Page ${p.page_id}`])), [pages]);
  useEffect(() => {
    runs?.data.forEach((r) => loadForms(r.meta_page_id));
  }, [runs, loadForms]);
  const formName = (r: MetaSyncRun) => {
    const f = (formsByPage[r.meta_page_id] ?? []).find((x) => x.id === r.meta_form_id);
    return f ? f.name ?? `Form ${f.form_id}` : "Lead Form";
  };

  async function runAction(key: string, fn: () => Promise<{ data: MetaSyncRun }>, success: string) {
    setBusy(key);
    setFlash(null);
    try {
      const res = await fn();
      setRuns((prev) => (prev ? { ...prev, data: prev.data.map((r) => (r.id === res.data.id ? res.data : r)) } : prev));
      setFlash({ tone: "success", text: success });
    } catch (e) {
      const err = toMetaError(e);
      setFlash({ tone: err.kind === "conflict" ? "warning" : "error", text: err.message });
      loadRuns();
    } finally {
      setBusy(null);
    }
  }

  const latestLimits = runs?.data[0]?.limits ?? null;

  return (
    <div className="space-y-5">
      <StartSync
        scope={scope}
        pages={pages}
        pagesError={pagesError}
        onRetryPages={loadPages}
        formsByPage={formsByPage}
        loadForms={loadForms}
        latestLimits={latestLimits}
        tenantNames={tenantNames}
        onStarted={(run) => {
          setFlash({ tone: "success", text: "Sync queued. It runs in the background; progress appears below." });
          setPage(1);
          setRuns((prev) => (prev ? { ...prev, data: [run, ...prev.data.filter((r) => r.id !== run.id)] } : prev));
          loadRuns();
        }}
      />

      <Card title="Sync history" description="Most recent first. Active syncs refresh automatically." actions={<Button variant="secondary" onClick={() => loadRuns()}>Refresh</Button>}>
        {flash && <div className="mb-4"><Notice tone={flash.tone} onDismiss={() => setFlash(null)}>{flash.text}</Notice></div>}
        {runsError ? (
          <ErrorPanel error={runsError} onRetry={() => loadRuns()} />
        ) : runs === null ? (
          <Loading label="Loading syncs…" />
        ) : runs.data.length === 0 ? (
          <Empty title="No syncs yet.">Start a sync above to import leads that arrived before the Page was connected.</Empty>
        ) : (
          <>
            <ul className="space-y-4" aria-live="polite">
              {runs.data.map((r) => {
                const note = syncNote(r);
                return (
                  <li key={r.id} className="rounded-xl border border-border/60 p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-semibold text-foreground">
                          {formName(r)} <span className="font-normal text-foreground/65">· {pageName[r.meta_page_id] ?? "Facebook Page"}</span>
                        </p>
                        <p className="text-xs text-foreground/70">
                          {formatDate(r.range_from)} – {formatDate(r.range_to)}
                          {scope === "platform" && r.client_id !== undefined && <> · Account: {tenantNames?.[r.client_id] ?? `#${r.client_id}`}</>}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <SyncStatusPill status={r.status} />
                        {isResumableSync(r) && (
                          <Button busy={busy === `resume-${r.id}`} onClick={() => runAction(`resume-${r.id}`, () => metaApi.resumeSync(scope, r.id), "Sync resumed. It continues from where it stopped.")}>
                            Resume
                          </Button>
                        )}
                        {isActiveSync(r) && (
                          <Button variant="secondary" busy={busy === `cancel-${r.id}`} onClick={() => setConfirmCancel(r)}>Cancel</Button>
                        )}
                      </div>
                    </div>
                    <dl className="mt-3 grid grid-cols-2 gap-2 text-center sm:grid-cols-5">
                      <Count label="Found" value={r.counts.fetched} />
                      <Count label="New leads" value={r.counts.imported} />
                      <Count label="Linked to existing" value={r.counts.linked} />
                      <Count label="Already imported" value={r.counts.duplicate} />
                      <Count label="Need attention" value={r.counts.quarantined} warn={r.counts.quarantined > 0} />
                    </dl>
                    <p className="mt-3 text-xs text-foreground/70">
                      {r.checkpoint_at ? <>Covered up to {formatDateTime(r.checkpoint_at)}</> : <>Not started yet</>}
                      {r.started_at && <> · Started {formatDateTime(r.started_at)}</>}
                      {r.completed_at && <> · Finished {formatDateTime(r.completed_at)}</>}
                      {r.next_attempt_at && isActiveSync(r) && <> · Next attempt {formatDateTime(r.next_attempt_at)}</>}
                      {" "}· Limit {r.limits.max_leads.toLocaleString()} leads
                    </p>
                    {note && (
                      <div className="mt-3">
                        <Notice tone={note.tone === "success" ? "success" : note.tone === "error" ? "error" : note.tone === "warning" ? "warning" : "info"}>{note.text}</Notice>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
            {runs.meta.last_page > 1 && (
              <Pagination page={runs.meta.current_page} lastPage={runs.meta.last_page} total={runs.meta.total} onChange={setPage} />
            )}
          </>
        )}
      </Card>

      <ConfirmDialog
        open={confirmCancel !== null}
        title="Cancel this sync?"
        message="Leads already imported stay in the CRM. You can start a new sync for the remaining dates later."
        confirmLabel="Cancel sync"
        cancelLabel="Keep running"
        destructive
        busy={confirmCancel !== null && busy === `cancel-${confirmCancel.id}`}
        onConfirm={async () => {
          if (!confirmCancel) return;
          await runAction(`cancel-${confirmCancel.id}`, () => metaApi.cancelSync(scope, confirmCancel.id), "Sync cancelled.");
          setConfirmCancel(null);
        }}
        onCancel={() => setConfirmCancel(null)}
      />
    </div>
  );
}

function Count({ label, value, warn }: { label: string; value: number; warn?: boolean }) {
  return (
    <div className="rounded-lg bg-input/30 px-2 py-2">
      <dt className="text-[11px] font-semibold uppercase tracking-wide text-foreground/65">{label}</dt>
      <dd className={`text-lg font-bold ${warn ? "text-amber-800 dark:text-amber-300" : "text-foreground"}`}>{value.toLocaleString()}</dd>
    </div>
  );
}

// ── Start a sync ───────────────────────────────────────────────────────────

function StartSync({
  scope,
  pages,
  pagesError,
  onRetryPages,
  formsByPage,
  loadForms,
  latestLimits,
  tenantNames,
  onStarted,
}: {
  scope: MetaScope;
  pages: MetaPage[] | null;
  pagesError: MetaUiError | null;
  onRetryPages: () => void;
  formsByPage: Record<number, MetaForm[]>;
  loadForms: (pageId: number) => void;
  latestLimits: MetaSyncRun["limits"] | null;
  tenantNames?: Record<number, string>;
  onStarted: (run: MetaSyncRun) => void;
}) {
  const latestEnd = latestSyncEndDay();
  const [pageId, setPageId] = useState<number | "">("");
  const [formId, setFormId] = useState<number | "">("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState(latestEnd);
  const [touched, setTouched] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const reviewRef = useRef<HTMLDivElement>(null);

  const connected = (pages ?? []).filter((p) => p.status === "connected");
  const forms = pageId === "" ? null : formsByPage[pageId]?.filter((f) => f.meta_page_id === pageId) ?? null;
  const rangeError = validateSyncRange(from, to, latestEnd);
  // Only a form the backend listed for the selected connected Page can be
  // chosen: a value that isn't in that list (e.g. a tampered <option>) is
  // ignored, never sent. The backend re-checks ownership regardless.
  const selectedPage = connected.find((p) => p.id === pageId);
  const selectedForm = forms?.find((f) => f.id === formId && f.meta_page_id === pageId);
  const ready = selectedPage !== undefined && selectedForm !== undefined && rangeError === null;
  const days = rangeError === null ? Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1 : 0;

  useEffect(() => { if (pageId !== "") loadForms(pageId); }, [pageId, loadForms]);
  useEffect(() => { if (reviewing) reviewRef.current?.focus(); }, [reviewing]);

  async function start() {
    if (!ready || !selectedForm) return;
    setStarting(true);
    setError(null);
    try {
      const res = await metaApi.startSync(scope, selectedForm.id, from, syncEndValue(to));
      onStarted(res.data);
      setReviewing(false);
      setFormId("");
      setFrom("");
    } catch (e) {
      setError(toMetaError(e).message);
      setReviewing(false);
    } finally {
      setStarting(false);
    }
  }

  return (
    <Card title="Import past leads" description="Fetch leads Meta already holds for a Lead Form and date range. Existing CRM leads are linked, never overwritten.">
      {pagesError ? (
        <ErrorPanel error={pagesError} onRetry={onRetryPages} />
      ) : pages === null ? (
        <Loading label="Loading Pages…" />
      ) : connected.length === 0 ? (
        <Empty title="No connected Pages.">Connect a Facebook Page first; past leads can only be imported from a connected Page.</Empty>
      ) : (
        <form
          noValidate
          onSubmit={(e) => { e.preventDefault(); setTouched(true); if (ready) setReviewing(true); }}
          className="grid gap-4 md:grid-cols-2 lg:grid-cols-4"
        >
          <Field label="Facebook Page">
            <select className={inputClass} value={pageId} onChange={(e) => { setPageId(e.target.value === "" ? "" : Number(e.target.value)); setFormId(""); setReviewing(false); }} aria-label="Facebook Page">
              <option value="">Choose a Page…</option>
              {connected.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name ?? `Page ${p.page_id}`}{scope === "platform" && p.client_id !== undefined ? ` — ${tenantNames?.[p.client_id] ?? `account #${p.client_id}`}` : ""}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Lead Form" hint={pageId !== "" && forms !== null && forms.length === 0 ? "No verified Lead Forms for this Page yet. A form appears after Meta delivers its first lead for this Page." : undefined}>
            <select className={inputClass} value={formId} disabled={pageId === "" || forms === null || forms.length === 0} onChange={(e) => { setFormId(e.target.value === "" ? "" : Number(e.target.value)); setReviewing(false); }} aria-label="Lead Form">
              <option value="">{pageId === "" ? "Choose a Page first" : forms === null ? "Loading forms…" : "Choose a form…"}</option>
              {(forms ?? []).map((f) => (
                <option key={f.id} value={f.id}>{f.name ?? `Form ${f.form_id}`}</option>
              ))}
            </select>
          </Field>
          <Field label="From">
            <input type="date" className={inputClass} value={from} max={to || latestEnd} onChange={(e) => { setFrom(e.target.value); setReviewing(false); }} aria-label="From date" aria-invalid={touched && rangeError !== null} />
          </Field>
          <Field label="To" hint={`Up to ${MAX_SYNC_RANGE_DAYS} days per sync, ending today (up to now) at the latest.`}>
            <input type="date" className={inputClass} value={to} min={from || undefined} max={latestEnd} onChange={(e) => { setTo(e.target.value); setReviewing(false); }} aria-label="To date" aria-invalid={touched && rangeError !== null} />
          </Field>
          <div className="md:col-span-2 lg:col-span-4 flex flex-wrap items-center justify-between gap-3">
            <p id="sync-range-error" role={touched && rangeError ? "alert" : undefined} className={`text-sm ${touched && rangeError ? "text-red-700 dark:text-red-400" : "text-foreground/70"}`}>
              {touched && rangeError ? rangeError : rangeError === null ? `${days} day${days === 1 ? "" : "s"} selected.` : "Choose a Page, a form and a date range."}
            </p>
            <Button type="submit" disabled={reviewing}>Review sync</Button>
          </div>
        </form>
      )}

      {reviewing && selectedPage && selectedForm && (
        <div ref={reviewRef} tabIndex={-1} className="mt-5 rounded-xl border border-primary/30 bg-primary/5 p-4 outline-none" aria-labelledby="sync-review-title">
          <h3 id="sync-review-title" className="text-sm font-bold text-foreground">Review before starting</h3>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-foreground/85">
            <li>Imports leads from <strong>{selectedForm.name ?? `Form ${selectedForm.form_id}`}</strong> on <strong>{selectedPage.name ?? "this Page"}</strong> created between <strong>{formatDate(`${from}T00:00:00`)}</strong> and <strong>{formatDate(`${to}T00:00:00`)}</strong> ({days} days).</li>
            <li>Leads already in the CRM (same phone or email) are linked, never changed. Leads imported before are skipped.</li>
            <li>
              Safety limits: each run imports at most {latestLimits ? <strong>{latestLimits.max_leads.toLocaleString()} leads</strong> : "a fixed number of leads"} and makes at most {latestLimits ? <strong>{latestLimits.max_graph_requests.toLocaleString()} Meta requests</strong> : "a fixed number of Meta requests"}. If a limit is reached the sync pauses with more work remaining and can be resumed. It is never reported as completed until the whole range is covered.
            </li>
            <li>Runs in the background; you can leave this page.</li>
          </ul>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button onClick={start} busy={starting}>Start sync</Button>
            <Button variant="secondary" onClick={() => setReviewing(false)} disabled={starting}>Back</Button>
          </div>
        </div>
      )}
      {error && <div className="mt-4"><Notice tone="error" onDismiss={() => setError(null)}>{error}</Notice></div>}
    </Card>
  );
}
