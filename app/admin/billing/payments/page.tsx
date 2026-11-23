"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Layout from "@/components/Layout";
import Pagination from "@/components/Pagination";
import StatusBadge from "@/components/StatusBadge";
import { api, PaginatedResponse, PaymentListRow } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatCurrency } from "@/lib/billingFormat";

const STATUS_OPTIONS = ["", "pending", "success", "failed"];

export default function PaymentsPage() {
  const { isSuperAdmin, loading: authLoading } = useAuth();
  const router = useRouter();
  const [rows, setRows] = useState<PaymentListRow[]>([]);
  const [page, setPage] = useState(1);
  const [lastPage, setLastPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");

  const fetchPayments = useCallback((targetPage: number, statusFilter: string) => {
    setLoading(true);
    setError("");
    const params = new URLSearchParams({ page: String(targetPage), per_page: "25" });
    if (statusFilter) params.set("status", statusFilter);
    api.get<PaginatedResponse<PaymentListRow>>(`/admin/billing/payments?${params.toString()}`)
      .then((res) => { setRows(res.data); setLastPage(res.meta.last_page); setTotal(res.meta.total); })
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load payments."))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!authLoading && !isSuperAdmin) { router.replace("/dashboard"); return; }
    if (!authLoading) fetchPayments(page, status);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authLoading, isSuperAdmin, page]);

  if (authLoading || !isSuperAdmin) return null;

  return (
    <Layout>
      <div className="p-4 sm:p-6 lg:p-8 bg-background min-h-screen max-w-6xl mx-auto">
        <div className="mb-6">
          <h1 className="text-3xl font-bold text-foreground tracking-tight">Payments</h1>
          <p className="mt-1 text-foreground/60 text-sm">
            <Link href="/admin/billing" className="text-primary hover:underline">Billing</Link> / Payments
          </p>
        </div>

        <div className="mb-6 bg-card border border-border/50 rounded-2xl p-4 flex flex-wrap gap-3 items-end">
          <div>
            <label className="block text-xs font-semibold text-foreground/50 uppercase tracking-wider mb-1">Status</label>
            <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); fetchPayments(1, e.target.value); }} className="px-3 py-2 bg-input border border-border/50 rounded-xl text-sm text-foreground w-44">
              {STATUS_OPTIONS.map((s) => <option key={s} value={s}>{s === "" ? "All statuses" : s}</option>)}
            </select>
          </div>
        </div>

        {error && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-500/20 bg-red-500/10 px-5 py-4 text-sm text-red-500">
            <span>{error}</span>
            <button type="button" onClick={() => fetchPayments(page, status)} className="font-semibold underline underline-offset-2">Retry</button>
          </div>
        )}

        <div className="bg-card border border-border/50 rounded-2xl overflow-hidden shadow-sm">
          {loading ? (
            <div className="flex items-center justify-center py-16"><div className="w-5 h-5 border-2 border-primary border-t-transparent rounded-full animate-spin" /></div>
          ) : rows.length === 0 ? (
            <p className="text-center py-16 text-foreground/40 text-sm">No payments match these filters.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-sm">
                <thead className="bg-input/50 border-b border-border/50">
                  <tr>
                    <th className="text-left px-5 py-3 text-xs font-bold text-foreground/50 uppercase tracking-wider">Tenant</th>
                    <th className="text-left px-5 py-3 text-xs font-bold text-foreground/50 uppercase tracking-wider">Amount</th>
                    <th className="text-left px-5 py-3 text-xs font-bold text-foreground/50 uppercase tracking-wider">Gateway Ref</th>
                    <th className="text-left px-5 py-3 text-xs font-bold text-foreground/50 uppercase tracking-wider">Status</th>
                    <th className="text-left px-5 py-3 text-xs font-bold text-foreground/50 uppercase tracking-wider">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {rows.map((p) => (
                    <tr key={p.id} className="hover:bg-input/30 transition-colors">
                      <td className="px-5 py-4 text-foreground/80">{p.client?.name ?? "—"}</td>
                      <td className="px-5 py-4 font-semibold text-foreground">{formatCurrency(p.amount, p.currency)}</td>
                      <td className="px-5 py-4 text-foreground/60 font-mono text-xs">{p.gateway_ref}</td>
                      <td className="px-5 py-4"><StatusBadge status={p.status} /></td>
                      <td className="px-5 py-4 text-foreground/60">{new Date(p.paid_at ?? p.created_at).toLocaleString()}</td>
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
