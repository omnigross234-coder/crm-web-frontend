"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { FaArrowLeft } from "react-icons/fa";
import Layout from "@/components/Layout";
import ConfirmDialog from "@/components/ConfirmDialog";
import { api, ApiResponse } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import {
  BulkAssignResult,
  HandoverPreview,
  ROLE_LABELS,
  formatHandoffDate,
  localDateString,
  useLeadHandoff,
} from "@/lib/leadHandoff";

/**
 * Lead handoff — leave cover. A sales user (for themselves) or an admin (for
 * any user of their company) hands the leads behind one day's pending
 * follow-ups to a colleague. Backend: GET /leads/handover-preview and
 * POST /leads/bulk-assign (reason=leave_cover, max 200, all or nothing).
 */
export default function HandoverPage() {
  const { isAdmin, user } = useAuth();
  const handoff = useLeadHandoff();

  const [fromUserId, setFromUserId] = useState("");
  const [date, setDate] = useState(() => localDateString(1));
  const [includeOverdue, setIncludeOverdue] = useState(false);
  const [preview, setPreview] = useState<HandoverPreview | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [toUserId, setToUserId] = useState("");
  const [note, setNote] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  const subjectReady = !isAdmin || fromUserId !== "";

  const loadPreview = useCallback(async () => {
    if (handoff.enabled !== true || !subjectReady || !date) return;
    setLoadingPreview(true);
    setErrorMessage("");
    try {
      const params = new URLSearchParams({ date, include_overdue: includeOverdue ? "1" : "0" });
      if (isAdmin) params.append("from_user_id", fromUserId);
      const res = await api.get<ApiResponse<HandoverPreview>>(`/leads/handover-preview?${params}`);
      setPreview(res.data);
      setSelected(new Set(res.data.leads.map((l) => l.id)));
      setToUserId("");
    } catch (err) {
      setPreview(null);
      setErrorMessage(err instanceof Error ? err.message : "Could not load follow-ups.");
    } finally {
      setLoadingPreview(false);
    }
  }, [handoff.enabled, subjectReady, date, includeOverdue, isAdmin, fromUserId]);

  useEffect(() => {
    loadPreview();
  }, [loadPreview]);

  const toUser = useMemo(
    () => preview?.candidates.find((c) => c.id === Number(toUserId)) ?? null,
    [preview, toUserId]
  );
  const allSelected = !!preview && preview.leads.length > 0 && selected.size === preview.leads.length;

  function toggle(id: number) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function submit() {
    if (!preview || !toUser || selected.size === 0) return;
    setSubmitting(true);
    setErrorMessage("");
    setSuccessMessage("");
    try {
      const trimmed = note.trim();
      const res = await api.post<ApiResponse<BulkAssignResult>>("/leads/bulk-assign", {
        lead_ids: Array.from(selected),
        to_user_id: toUser.id,
        reason: "leave_cover",
        ...(trimmed ? { note: trimmed } : {}),
        ...(isAdmin ? { from_user_id: Number(fromUserId) } : {}),
      });
      const skipped = res.data.skipped_ids.length;
      setSuccessMessage(
        `${res.data.moved_count} lead(s) handed over to ${toUser.name}.` +
          (skipped ? ` ${skipped} skipped because they had already moved.` : "")
      );
      setNote("");
      await loadPreview();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Could not hand over the leads.");
    } finally {
      setSubmitting(false);
      setConfirming(false);
    }
  }

  const fieldClass =
    "w-full px-3 py-2 bg-input border border-border/50 rounded-xl text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40 transition-all";

  return (
    <Layout>
      <div className="min-h-full bg-background p-4 sm:p-6 lg:p-8">
        <div className="mx-auto max-w-4xl">
          <Link href="/leads" className="inline-flex items-center gap-1 text-sm text-foreground/60 hover:text-primary transition-colors">
            <FaArrowLeft className="w-3 h-3" /> Leads
          </Link>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-foreground">Hand over follow-ups</h1>
          <p className="mt-1 text-sm text-foreground/60">
            On leave? Hand the leads behind a day&apos;s follow-ups to a colleague. Use{" "}
            <Link href="/leads/handover/return" className="font-semibold text-primary hover:underline">Return leave cover</Link>{" "}
            to get them back afterwards.
          </p>

          {handoff.enabled === null && <p className="mt-8 text-sm text-foreground/50">Loading…</p>}
          {handoff.enabled === false && (
            <p className="mt-8 rounded-xl border border-border/50 bg-card p-5 text-sm text-foreground/60">
              Handing over follow-ups is not available for your account.
            </p>
          )}

          {handoff.enabled === true && (
            <>
              {successMessage && (
                <div role="status" className="mt-6 rounded-xl border border-primary/20 bg-primary/10 px-4 py-3 text-sm font-medium text-primary">
                  {successMessage}
                </div>
              )}
              {errorMessage && (
                <div role="alert" className="mt-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
                  {errorMessage}
                </div>
              )}

              {/* Step 1: whose follow-ups, which day */}
              <div className="mt-6 grid grid-cols-1 gap-4 rounded-2xl border border-border/50 bg-card p-5 shadow-sm sm:grid-cols-3">
                {isAdmin && (
                  <label className="text-sm">
                    <span className="mb-1 block text-xs font-medium text-foreground/60">Whose follow-ups</span>
                    <select value={fromUserId} onChange={(e) => setFromUserId(e.target.value)} className={fieldClass}>
                      <option value="">— Select user —</option>
                      {handoff.users.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name} ({ROLE_LABELS[u.role] ?? u.role}){u.id === user?.id ? " — you" : ""}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <label className="text-sm">
                  <span className="mb-1 block text-xs font-medium text-foreground/60">Follow-ups due on</span>
                  <input
                    type="date"
                    value={date}
                    min={localDateString(0)}
                    onChange={(e) => setDate(e.target.value)}
                    className={fieldClass}
                  />
                </label>
                <label className="flex items-center gap-2 self-end pb-2 text-sm text-foreground/80">
                  <input
                    type="checkbox"
                    checked={includeOverdue}
                    onChange={(e) => setIncludeOverdue(e.target.checked)}
                    className="h-4 w-4 accent-primary"
                  />
                  Also include overdue follow-ups
                </label>
              </div>

              {/* Step 2: pick leads */}
              {!subjectReady ? (
                <p className="mt-6 text-sm text-foreground/50">Select whose follow-ups to hand over.</p>
              ) : loadingPreview ? (
                <p className="mt-6 text-sm text-foreground/50">Loading follow-ups…</p>
              ) : preview && (
                <div className="mt-6 overflow-hidden rounded-2xl border border-border/50 bg-card shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/50 bg-input/30 px-5 py-3">
                    <h2 className="font-semibold text-foreground">
                      {preview.total} lead(s) with follow-ups{preview.from_user.id !== user?.id ? ` for ${preview.from_user.name}` : ""}
                    </h2>
                    {preview.leads.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setSelected(allSelected ? new Set() : new Set(preview.leads.map((l) => l.id)))}
                        className="text-xs font-semibold text-primary hover:underline"
                      >
                        {allSelected ? "Untick all" : "Tick all"}
                      </button>
                    )}
                  </div>
                  {preview.truncated && (
                    <p className="border-b border-border/50 bg-amber-500/10 px-5 py-2 text-xs font-medium text-amber-800 dark:text-amber-300">
                      Only the first {preview.max} leads are shown — hand these over, then the rest will appear.
                    </p>
                  )}
                  {preview.leads.length === 0 ? (
                    <p className="px-5 py-8 text-center text-sm text-foreground/40">No pending follow-ups on this day.</p>
                  ) : (
                    <ul className="divide-y divide-border/50">
                      {preview.leads.map((lead) => (
                        <li key={lead.id} className="px-5 py-3">
                          <label className="flex cursor-pointer items-start gap-3">
                            <input
                              type="checkbox"
                              checked={selected.has(lead.id)}
                              onChange={() => toggle(lead.id)}
                              className="mt-1 h-4 w-4 accent-primary"
                            />
                            <span className="min-w-0 flex-1">
                              <span className="block font-medium text-foreground">{lead.name}</span>
                              <span className="block text-xs text-foreground/50">
                                {[lead.company, lead.phone].filter(Boolean).join(" · ") || "—"}
                              </span>
                              {lead.followups.map((f) => (
                                <span key={f.id} className="mt-1 block text-xs text-foreground/70">
                                  📅 {formatHandoffDate(f.next_followup_datetime ?? f.next_followup_date)} — {f.note}
                                </span>
                              ))}
                            </span>
                          </label>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {/* Step 3: who covers */}
              {preview && preview.leads.length > 0 && subjectReady && !loadingPreview && (
                <div className="mt-6 space-y-3 rounded-2xl border border-border/50 bg-card p-5 shadow-sm">
                  <label className="block text-sm">
                    <span className="mb-1 block text-xs font-medium text-foreground/60">Hand over to</span>
                    <select value={toUserId} onChange={(e) => setToUserId(e.target.value)} className={fieldClass}>
                      <option value="">— Select user —</option>
                      {preview.candidates.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} ({ROLE_LABELS[c.role] ?? c.role}) — {c.due_count} follow-up(s) of their own that day
                        </option>
                      ))}
                    </select>
                  </label>
                  <textarea
                    value={note}
                    onChange={(e) => setNote(e.target.value.slice(0, 500))}
                    maxLength={500}
                    rows={2}
                    placeholder="Note (optional), e.g. On leave 24 Nov"
                    aria-label="Handover note"
                    className={`${fieldClass} resize-none placeholder:text-foreground/40`}
                  />
                  <button
                    type="button"
                    onClick={() => setConfirming(true)}
                    disabled={!toUser || selected.size === 0 || submitting}
                    className="w-full rounded-xl bg-primary py-2.5 text-sm font-semibold text-primary-foreground shadow-sm shadow-primary/20 transition-all hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {submitting ? "Handing over…" : `Hand over ${selected.size} lead(s)`}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={confirming}
        title={`Hand over ${selected.size} lead(s) to ${toUser?.name ?? "this user"}?`}
        message={`They become the owner of these leads and their pending follow-ups${
          preview && preview.from_user.id !== user?.id ? ` (from ${preview.from_user.name})` : ""
        }. The previous owner keeps view-only access and can get them back with Return leave cover.`}
        confirmLabel="Hand over"
        busy={submitting}
        onConfirm={submit}
        onCancel={() => setConfirming(false)}
      />
    </Layout>
  );
}
