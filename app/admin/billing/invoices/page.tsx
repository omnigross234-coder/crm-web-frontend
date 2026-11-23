"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Layout from "@/components/Layout";
import Pagination from "@/components/Pagination";
import StatusBadge from "@/components/StatusBadge";
import { api, InvoiceListRow, PaginatedResponse } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatCurrency } from "@/lib/billingFormat";

export default function InvoicesPage() {
  const { isSuperAdmin, loading: authLoading } = useAuth();
  const router = useRouter();
  const [rows, setRows] = useState<InvoiceListRow[]>([]);
  const [page, setPage] = useState(1);
  const [lastPage, setLastPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [downloadingId, setDownloadingId] = useState<number | null>(null);

  const fetchInvoices = useCallback((targetPage: number) => {
    setLoading(true);
    setError("");
    api.get<PaginatedResponse<InvoiceListRow>>(`/admin/billing/invoices?page=${targetPage}&per_page=25`)
      .then((res) => { setRows(res.data); setLastPage(res.meta.last_page); setTotal(res.meta.total); })
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load invoices."))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!authLoading && !isSuperAdmin) { router.replace("/dashboard"); return; }
    if (!authLoading) fetchInvoices(page);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authLoading, isSuperAdmin, page]);

  async function downloadInvoice(invoiceId: number, invoiceNumber: string) {
    setDownloadingId(invoiceId);
    setError("");
    try {
      await api.download(`/billing/invoices/${invoiceId}/download`, `${invoiceNumber}.pdf`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to download invoice.");
    } finally {
      setDownloadingId(null);
    }
  }

  if (authLoading || !isSuperAdmin) return null;

  return (
    <Layout>
      <div className="p-4 sm:p-6 lg:p-8 bg-background min-h-screen max-w-6xl mx-auto">
        <div className="mb-6">
          <h1 className="text-3xl font-bold text-foreground tracking-tight">Invoices</h1>
          <p className="mt-1 text-foreground/60 text-sm">
            <Link href="/admin/billing" className="text-primary hover:underline">Billing</Link> / Invoices
          </p>
        </div>

        {error && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-500/20 bg-red-500/10 px-5 py-4 text-sm text-red-500">
            <span>{error}</span>
            <button type="button" onClick={() => fetchInvoices(page)} className="font-semibold underline underline-offset-2">Retry</button>
          </div>
        )}

        <div className="bg-card border border-border/50 rounded-2xl overflow-hidden shadow-sm">
          {loading ? (
            <div className="flex items-center justify-center py-16"><div className="w-5 h-5 border-2 border-primary border-t-transparent rounded-full animate-spin" /></div>
          ) : rows.length === 0 ? (
            <p className="text-center py-16 text-foreground/40 text-sm">No invoices yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-sm">
                <thead className="bg-input/50 border-b border-border/50">
                  <tr>
                    <th className="text-left px-5 py-3 text-xs font-bold text-foreground/50 uppercase tracking-wider">Invoice #</th>
                    <th className="text-left px-5 py-3 text-xs font-bold text-foreground/50 uppercase tracking-wider">Tenant</th>
                    <th className="text-left px-5 py-3 text-xs font-bold text-foreground/50 uppercase tracking-wider">Total</th>
                    <th className="text-left px-5 py-3 text-xs font-bold text-foreground/50 uppercase tracking-wider">Status</th>
                    <th className="text-left px-5 py-3 text-xs font-bold text-foreground/50 uppercase tracking-wider">Issued</th>
                    <th className="text-right px-5 py-3 text-xs font-bold text-foreground/50 uppercase tracking-wider">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {rows.map((inv) => (
                    <tr key={inv.id} className="hover:bg-input/30 transition-colors">
                      <td className="px-5 py-4 text-foreground/80 font-mono text-xs">{inv.invoice_number}</td>
                      <td className="px-5 py-4 text-foreground/80">{inv.client?.name ?? "—"}</td>
                      <td className="px-5 py-4 font-semibold text-foreground">{formatCurrency(inv.total_amount)}</td>
                      <td className="px-5 py-4"><StatusBadge status={inv.status} /></td>
                      <td className="px-5 py-4 text-foreground/60">{new Date(inv.issued_at).toLocaleDateString()}</td>
                      <td className="px-5 py-4 text-right">
                        <button
                          type="button"
                          onClick={() => void downloadInvoice(inv.id, inv.invoice_number)}
                          disabled={downloadingId === inv.id}
                          className="text-xs font-semibold text-primary px-3 py-1.5 rounded-lg bg-primary/10 border border-primary/20 hover:bg-primary/20 disabled:opacity-50 transition-all"
                        >
                          {downloadingId === inv.id ? "Downloading…" : "Download"}
                        </button>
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
