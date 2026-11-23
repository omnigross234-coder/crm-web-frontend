"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Layout from "@/components/Layout";
import Pagination from "@/components/Pagination";
import StatusBadge from "@/components/StatusBadge";
import { api, PaginatedResponse, SubscriptionListRow } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatCurrency } from "@/lib/billingFormat";

const STATUS_OPTIONS = ["", "trial", "trial_expired", "active", "expired", "suspended", "cancelled"];

export default function SubscriptionsPage() {
  const { isSuperAdmin, loading: authLoading } = useAuth();
  const router = useRouter();
  const [rows, setRows] = useState<SubscriptionListRow[]>([]);
  const [page, setPage] = useState(1);
  const [lastPage, setLastPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");

  const fetchSubscriptions = useCallback((targetPage: number, statusFilter: string, searchFilter: string) => {
    setLoading(true);
    setError("");
    const params = new URLSearchParams({ page: String(targetPage), per_page: "25" });
    if (statusFilter) params.set("status", statusFilter);
    if (searchFilter.trim()) params.set("search", searchFilter.trim());
    api.get<PaginatedResponse<SubscriptionListRow>>(`/admin/billing/subscriptions?${params.toString()}`)
      .then((res) => { setRows(res.data); setLastPage(res.meta.last_page); setTotal(res.meta.total); })
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load subscriptions."))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!authLoading && !isSuperAdmin) { router.replace("/dashboard"); return; }
    if (!authLoading) fetchSubscriptions(page, status, search);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authLoading, isSuperAdmin, page]);

  function applyFilters(e: React.FormEvent) {
    e.preventDefault();
    setPage(1);
    fetchSubscriptions(1, status, search);
  }

  if (authLoading || !isSuperAdmin) return null;

  return (
    <Layout>
      <div className="p-4 sm:p-6 lg:p-8 bg-background min-h-screen max-w-7xl mx-auto">
        <div className="mb-6">
          <h1 className="text-3xl font-bold text-foreground tracking-tight">Subscriptions</h1>
          <p className="mt-1 text-foreground/60 text-sm">
            <Link href="/admin/billing" className="text-primary hover:underline">Billing</Link> / Subscriptions
          </p>
        </div>

        <form onSubmit={applyFilters} className="mb-6 bg-card border border-border/50 rounded-2xl p-4 flex flex-wrap gap-3 items-end">
          <div>
            <label className="block text-xs font-semibold text-foreground/50 uppercase tracking-wider mb-1">Tenant search</label>
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Client name…" className="px-3 py-2 bg-input border border-border/50 rounded-xl text-sm text-foreground placeholder:text-foreground/40 w-56" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-foreground/50 uppercase tracking-wider mb-1">Status</label>
            <select value={status} onChange={(e) => setStatus(e.target.value)} className="px-3 py-2 bg-input border border-border/50 rounded-xl text-sm text-foreground w-44">
              {STATUS_OPTIONS.map((s) => <option key={s} value={s}>{s === "" ? "All statuses" : s}</option>)}
            </select>
          </div>
          <button type="submit" className="bg-primary hover:brightness-110 text-primary-foreground text-sm font-semibold px-4 py-2 rounded-xl transition-all">Apply</button>
          {(status || search) && (
            <button type="button" onClick={() => { setStatus(""); setSearch(""); setPage(1); fetchSubscriptions(1, "", ""); }} className="text-sm font-semibold text-foreground/60 hover:text-foreground px-3 py-2 rounded-xl border border-border/50 hover:bg-input/50">
              Clear
            </button>
          )}
        </form>

        {error && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-500/20 bg-red-500/10 px-5 py-4 text-sm text-red-500">
            <span>{error}</span>
            <button type="button" onClick={() => fetchSubscriptions(page, status, search)} className="font-semibold underline underline-offset-2">Retry</button>
          </div>
        )}

        <div className="bg-card border border-border/50 rounded-2xl overflow-hidden shadow-sm">
          {loading ? (
            <div className="flex items-center justify-center py-16"><div className="w-5 h-5 border-2 border-primary border-t-transparent rounded-full animate-spin" /></div>
          ) : rows.length === 0 ? (
            <p className="text-center py-16 text-foreground/40 text-sm">No subscriptions match these filters.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] text-sm">
                <thead className="bg-input/50 border-b border-border/50">
                  <tr>
                    <th className="text-left px-5 py-3 text-xs font-bold text-foreground/50 uppercase tracking-wider">Tenant</th>
                    <th className="text-left px-5 py-3 text-xs font-bold text-foreground/50 uppercase tracking-wider">Plan</th>
                    <th className="text-left px-5 py-3 text-xs font-bold text-foreground/50 uppercase tracking-wider">Status</th>
                    <th className="text-left px-5 py-3 text-xs font-bold text-foreground/50 uppercase tracking-wider">Period End</th>
                    <th className="text-left px-5 py-3 text-xs font-bold text-foreground/50 uppercase tracking-wider">Latest Payment</th>
                    <th className="text-right px-5 py-3 text-xs font-bold text-foreground/50 uppercase tracking-wider">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {rows.map((row) => (
                    <tr key={row.id} className="hover:bg-input/30 transition-colors">
                      <td className="px-5 py-4 text-foreground/80">{row.client?.name ?? "—"}</td>
                      <td className="px-5 py-4 text-foreground/80">{row.plan ? `${row.plan.name} (${formatCurrency(row.plan.price)})` : "—"}</td>
                      <td className="px-5 py-4"><StatusBadge status={row.status} /></td>
                      <td className="px-5 py-4 text-foreground/60">{row.current_period_end ? new Date(row.current_period_end).toLocaleDateString() : "—"}</td>
                      <td className="px-5 py-4">{row.latest_payment_status ? <StatusBadge status={row.latest_payment_status} /> : <span className="text-foreground/40">—</span>}</td>
                      <td className="px-5 py-4 text-right">
                        <Link href={`/admin/billing/subscriptions/${row.id}`} className="text-xs font-semibold text-primary px-3 py-1.5 rounded-lg bg-primary/10 border border-primary/20 hover:bg-primary/20 transition-all">
                          View
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <Pagination page={page} lastPage={lastPage} total={total} onChange={setPage} />
      </div>
    </Layout>
  );
}
