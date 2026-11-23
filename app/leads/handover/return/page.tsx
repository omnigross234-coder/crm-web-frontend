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
  HandoffPerson,
  LeaveCoverReceived,
  LeaveCoverReceivedRow,
  ROLE_LABELS,
  formatHandoffDate,
  useLeadHandoff,
} from "@/lib/leadHandoff";

interface OwnerGroup {
  owner: HandoffPerson;
  rows: LeaveCoverReceivedRow[];
}

/**
 * Lead handoff — return leave cover. Lists the leads a holder received as
 * leave cover (and still holds), grouped by original owner, and gives them
 * back in one step. Backend: GET /leads/leave-cover-received and
 * POST /leads/bulk-assign (reason=return). Only leads whose latest handoff is
 * that leave cover can be returned; anything else is skipped server-side.
 */
export default function ReturnLeaveCoverPage() {
  const { isAdmin, user } = useAuth();
  const handoff = useLeadHandoff();

  const [holderId, setHolderId] = useState("");
  const [data, setData] = useState<LeaveCoverReceived | null>(null);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [returning, setReturning] = useState<OwnerGroup | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  const subjectReady = !isAdmin || holderId !== "";

  const load = useCallback(async () => {
    if (handoff.enabled !== true || !subjectReady) return;
    setLoading(true);
    setErrorMessage("");
    try {
      const params = new URLSearchParams();
      if (isAdmin) params.append("holder_id", holderId);
      const res = await api.get<ApiResponse<LeaveCoverReceived>>(`/leads/leave-cover-received?${params}`);
      setData(res.data);
      setSelected(new Set(res.data.leads.map((r) => r.lead.id)));
    } catch (err) {
      setData(null);
      setErrorMessage(err instanceof Error ? err.message : "Could not load leave-cover leads.");
    } finally {
      setLoading(false);
    }
  }, [handoff.enabled, subjectReady, isAdmin, holderId]);

  useEffect(() => {
    load();
  }, [load]);

  const groups = useMemo<OwnerGroup[]>(() => {
    const byOwner = new Map<number, OwnerGroup>();
    for (const row of data?.leads ?? []) {
      if (!row.original_owner) continue;
      const group = byOwner.get(row.original_owner.id) ?? { owner: row.original_owner, rows: [] };
      group.rows.push(row);
      byOwner.set(row.original_owner.id, group);
    }
    return Array.from(byOwner.values());
  }, [data]);

  function toggle(id: number) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function selectedIn(group: OwnerGroup) {
    return group.rows.map((r) => r.lead.id).filter((id) => selected.has(id));
  }

  async function submit() {
    if (!returning) return;
    const ids = selectedIn(returning);
    if (ids.length === 0) return;
    setSubmitting(true);
    setErrorMessage("");
    setSuccessMessage("");
    try {
      const res = await api.post<ApiResponse<BulkAssignResult>>("/leads/bulk-assign", {
        lead_ids: ids,
        to_user_id: returning.owner.id,
        reason: "return",
        ...(isAdmin ? { from_user_id: Number(holderId) } : {}),
      });
      const skipped = res.data.skipped_ids.length;
      setSuccessMessage(
        `${res.data.moved_count} lead(s) returned to ${returning.owner.name}.` +
          (skipped ? ` ${skipped} skipped because they had already moved.` : "")
      );
      await load();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Could not return the leads.");
    } finally {
      setSubmitting(false);
      setReturning(null);
    }
  }

  return (
    <Layout>
      <div className="min-h-full bg-background p-4 sm:p-6 lg:p-8">
        <div className="mx-auto max-w-4xl">
          <Link href="/leads" className="inline-flex items-center gap-1 text-sm text-foreground/60 hover:text-primary transition-colors">
            <FaArrowLeft className="w-3 h-3" /> Leads
          </Link>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-foreground">Return leave cover</h1>
          <p className="mt-1 text-sm text-foreground/60">
            Give leads you covered during someone&apos;s leave back to them. Only leads still with you, and not moved again since, are listed.
          </p>

          {handoff.enabled === null && <p className="mt-8 text-sm text-foreground/50">Loading…</p>}
          {handoff.enabled === false && (
            <p className="mt-8 rounded-xl border border-border/50 bg-card p-5 text-sm text-foreground/60">
              Returning leave cover is not available for your account.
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

              {isAdmin && (
                <div className="mt-6 rounded-2xl border border-border/50 bg-card p-5 shadow-sm">
                  <label className="block text-sm sm:max-w-sm">
                    <span className="mb-1 block text-xs font-medium text-foreground/60">Who is holding the leave-cover leads</span>
                    <select
                      value={holderId}
                      onChange={(e) => setHolderId(e.target.value)}
                      className="w-full px-3 py-2 bg-input border border-border/50 rounded-xl text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40 transition-all"
                    >
                      <option value="">— Select user —</option>
                      {handoff.users.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name} ({ROLE_LABELS[u.role] ?? u.role}){u.id === user?.id ? " — you" : ""}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              )}

              {!subjectReady ? (
                <p className="mt-6 text-sm text-foreground/50">Select who is holding the leads.</p>
              ) : loading ? (
                <p className="mt-6 text-sm text-foreground/50">Loading…</p>
              ) : groups.length === 0 ? (
                <p className="mt-6 rounded-xl border border-border/50 bg-card p-5 text-center text-sm text-foreground/50">
                  No leave-cover leads to return.
                </p>
              ) : (
                groups.map((group) => {
                  const count = selectedIn(group).length;
                  return (
                    <div key={group.owner.id} className="mt-6 overflow-hidden rounded-2xl border border-border/50 bg-card shadow-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/50 bg-input/30 px-5 py-3">
                        <h2 className="font-semibold text-foreground">
                          From {group.owner.name} · {group.rows.length} lead(s)
                        </h2>
                        <button
                          type="button"
                          onClick={() => setReturning(group)}
                          disabled={count === 0 || submitting}
                          className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground shadow-sm shadow-primary/20 transition-all hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          Return {count} to {group.owner.name}
                        </button>
                      </div>
                      <ul className="divide-y divide-border/50">
                        {group.rows.map((row) => (
                          <li key={row.lead.id} className="px-5 py-3">
                            <label className="flex cursor-pointer items-start gap-3">
                              <input
                                type="checkbox"
                                checked={selected.has(row.lead.id)}
                                onChange={() => toggle(row.lead.id)}
                                className="mt-1 h-4 w-4 accent-primary"
                              />
                              <span className="min-w-0 flex-1">
                                <Link href={`/leads/${row.lead.id}`} className="font-medium text-foreground hover:text-primary">
                                  {row.lead.name}
                                </Link>
                                <span className="block text-xs text-foreground/50">
                                  {[row.lead.company, row.lead.phone].filter(Boolean).join(" · ") || "—"} · received{" "}
                                  {formatHandoffDate(row.handed_over_at)}
                                </span>
                                {row.note && <span className="mt-1 block text-xs text-foreground/70">“{row.note}”</span>}
                              </span>
                            </label>
                          </li>
                        ))}
                      </ul>
                    </div>
                  );
                })
              )}
            </>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={returning !== null}
        title={`Return ${returning ? selectedIn(returning).length : 0} lead(s) to ${returning?.owner.name ?? ""}?`}
        message="They become the owner again, together with the pending follow-ups on these leads."
        confirmLabel="Return"
        busy={submitting}
        onConfirm={submit}
        onCancel={() => setReturning(null)}
      />
    </Layout>
  );
}
