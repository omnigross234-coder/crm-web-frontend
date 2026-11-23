"use client";

import { LeadImport, STATUS_LABELS } from "@/lib/leadImport";

function formatSeconds(totalSeconds: number): string {
  if (totalSeconds < 60) return `${totalSeconds}s`;
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (minutes < 60) return `${minutes}m ${seconds}s`;
  const hours = Math.floor(minutes / 60);
  return `${hours}h ${minutes % 60}m`;
}

function formatDuration(startedAt: string | null, endedAt: string | null): string | null {
  if (!startedAt || !endedAt) return null;
  const ms = new Date(endedAt).getTime() - new Date(startedAt).getTime();
  if (!Number.isFinite(ms) || ms < 0) return null;
  return formatSeconds(Math.round(ms / 1000));
}

interface Props {
  importJob: LeadImport;
  showEstimate?: boolean;
}

/**
 * Reused for both the live/polling view during an active import and the
 * final Results view — the numbers mean the same thing either way, only
 * whether they're still moving differs.
 */
export default function ImportProgressCard({ importJob, showEstimate = true }: Props) {
  const total = importJob.total_rows ?? 0;
  const processed = importJob.processed_rows;
  const percent = total > 0 ? Math.min(100, Math.round((processed / total) * 100)) : 0;
  const isImporting = importJob.status === "processing" || importJob.status === "queued";
  const duration = formatDuration(importJob.started_at, importJob.completed_at);

  const rowsPerSecond =
    showEstimate && isImporting && importJob.started_at && processed > 0
      ? processed / Math.max(1, (Date.now() - new Date(importJob.started_at).getTime()) / 1000)
      : null;
  const etaSeconds =
    rowsPerSecond && rowsPerSecond > 0 && total > processed
      ? Math.round((total - processed) / rowsPerSecond)
      : null;

  return (
    <div className="rounded-2xl border border-border bg-card p-5 sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-foreground">{STATUS_LABELS[importJob.status]}</p>
          {total > 0 && (
            <p className="mt-0.5 text-xs text-muted-text">
              {processed.toLocaleString()} / {total.toLocaleString()} rows processed
            </p>
          )}
        </div>
        {duration && <span className="text-xs text-muted-text">Took {duration}</span>}
        {!duration && etaSeconds !== null && etaSeconds > 0 && (
          <span className="text-xs text-muted-text">~{formatSeconds(etaSeconds)} remaining</span>
        )}
      </div>

      {total > 0 && (
        <div className="mb-5 h-2.5 w-full overflow-hidden rounded-full bg-input">
          <div
            className="h-full rounded-full bg-primary transition-all duration-500"
            style={{ width: `${percent}%` }}
          />
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Created" value={importJob.created_rows} tone="good" />
        <Stat label="Updated" value={importJob.updated_rows} tone="neutral" />
        <Stat label="Skipped" value={importJob.skipped_rows} tone="neutral" />
        <Stat label="Errors" value={importJob.failed_rows} tone={importJob.failed_rows > 0 ? "bad" : "neutral"} />
      </div>
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone: "good" | "bad" | "neutral" }) {
  const toneClass =
    tone === "good" ? "text-green-600" : tone === "bad" ? "text-red-600" : "text-foreground";
  return (
    <div className="rounded-xl border border-border bg-input/40 px-3 py-2.5 text-center">
      <p className={`text-lg font-bold ${toneClass}`}>{value.toLocaleString()}</p>
      <p className="text-[11px] uppercase tracking-wide text-muted-text">{label}</p>
    </div>
  );
}
