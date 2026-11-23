"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, usePathname, useRouter } from "next/navigation";
import Layout from "@/components/Layout";
import ConfirmDialog from "@/components/ConfirmDialog";
import StatusBadge from "@/components/StatusBadge";
import { api, ApiResponse, PlanRecord, SubscriptionDetail } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatCurrency } from "@/lib/billingFormat";

type ActionKind = "suspend" | "activate" | "cancel" | "extend-trial" | "change-plan" | null;

// This app is a static export (output: 'export') — the [id] route is only
// ever built with a single "placeholder" static param (see page.tsx's
// generateStaticParams and public/.htaccess's rewrite rules, which serve
// that same placeholder/index.html for any real subscription ID). The
// actual ID therefore has to be parsed back out of the real URL at
// runtime rather than trusted from useParams(), which would just say
// "placeholder" — same pattern already used by app/leads/[id].
function getSubscriptionIdFromPath(pathname: string, fallback: string) {
  const match = pathname.match(/\/admin\/billing\/subscriptions\/([^/]+)\/?$/);
  return match?.[1] ?? fallback;
}

export default function SubscriptionDetailPage() {
  const { isSuperAdmin, loading: authLoading } = useAuth();
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const pathname = usePathname();
  const id = getSubscriptionIdFromPath(pathname, params.id);

  const [subscription, setSubscription] = useState<SubscriptionDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const [plans, setPlans] = useState<PlanRecord[]>([]);
  const [selectedPlanId, setSelectedPlanId] = useState("");
  const [extendDays, setExtendDays] = useState("7");
  const [suspendReason, setSuspendReason] = useState("");

  const [pendingAction, setPendingAction] = useState<ActionKind>(null);
  const [busy, setBusy] = useState(false);
  const [downloadingInvoiceId, setDownloadingInvoiceId] = useState<number | null>(null);

  async function downloadInvoice(invoiceId: number, invoiceNumber: string) {
    setDownloadingInvoiceId(invoiceId);
    setError("");
    try {
      await api.download(`/billing/invoices/${invoiceId}/download`, `${invoiceNumber}.pdf`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to download invoice.");
    } finally {
      setDownloadingInvoiceId(null);
    }
  }

  const fetchSubscription = useCallback(() => {
    setLoading(true);
    setError("");
    api.get<ApiResponse<SubscriptionDetail>>(`/admin/billing/subscriptions/${id}`)
      .then((res) => setSubscription(res.data))
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load subscription."))
      .finally(() => setLoading(false));
  }, [id]);

  useEffect(() => {
    if (!authLoading && !isSuperAdmin) { router.replace("/dashboard"); return; }
    if (!authLoading) {
      fetchSubscription();
      api.get<ApiResponse<PlanRecord[]>>("/admin/billing/plans").then((res) => setPlans(res.data.filter((p) => p.status === "active"))).catch(() => {});
    }
  }, [authLoading, isSuperAdmin, router, fetchSubscription]);

  async function runAction() {
    if (!pendingAction || !subscription) return;
    setBusy(true);
    setError("");
    try {
      if (pendingAction === "suspend") {
        await api.post(`/admin/billing/subscriptions/${id}/suspend`, { reason: suspendReason || undefined });
        setMessage("Subscription suspended.");
      } else if (pendingAction === "activate") {
        await api.post(`/admin/billing/subscriptions/${id}/activate`, {});
        setMessage("Subscription activated.");
      } else if (pendingAction === "cancel") {
        await api.post(`/admin/billing/subscriptions/${id}/cancel`, {});
        setMessage("Subscription cancelled.");
      } else if (pendingAction === "extend-trial") {
        await api.post(`/admin/billing/subscriptions/${id}/extend-trial`, { days: parseInt(extendDays, 10) });
        setMessage(`Trial extended by ${extendDays} day(s).`);
      } else if (pendingAction === "change-plan") {
        await api.post(`/admin/billing/subscriptions/${id}/change-plan`, { plan_id: parseInt(selectedPlanId, 10) });
        setMessage("Plan changed.");
      }
      setPendingAction(null);
      await fetchSubscription();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed.");
      setPendingAction(null);
    } finally {
      setBusy(false);
    }
  }

  if (authLoading || !isSuperAdmin) return null;

  const s = subscription;

  return (
    <Layout>
      <div className="p-4 sm:p-6 lg:p-8 bg-background min-h-screen max-w-5xl mx-auto">
        <div className="mb-6">
          <p className="text-sm text-foreground/60 mb-1">
            <Link href="/admin/billing" className="text-primary hover:underline">Billing</Link> / <Link href="/admin/billing/subscriptions" className="text-primary hover:underline">Subscriptions</Link> / #{id}
          </p>
          <h1 className="text-3xl font-bold text-foreground tracking-tight">Subscription #{id}</h1>
        </div>

        {message && <div className="mb-4 rounded-xl border border-emerald-500/20 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-600 dark:text-emerald-400">{message}</div>}
        {error && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-500">
            <span>{error}</span>
            <button type="button" onClick={fetchSubscription} className="font-semibold underline underline-offset-2">Retry</button>
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center py-24"><div className="w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin" /></div>
        ) : !s ? (
          <p className="text-center py-24 text-foreground/40 text-sm">Not found.</p>
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
              <div className="bg-card border border-border/50 rounded-2xl p-5"><p className="text-xs font-bold text-foreground/50 uppercase tracking-wider">Tenant</p><p className="mt-2 font-semibold text-foreground">{s.client?.name ?? "—"}</p></div>
              <div className="bg-card border border-border/50 rounded-2xl p-5"><p className="text-xs font-bold text-foreground/50 uppercase tracking-wider">Plan</p><p className="mt-2 font-semibold text-foreground">{s.plan?.name ?? "—"} {s.plan && `(${formatCurrency(s.plan.price)}/${s.plan.billing_cycle})`}</p></div>
              <div className="bg-card border border-border/50 rounded-2xl p-5"><p className="text-xs font-bold text-foreground/50 uppercase tracking-wider">Status</p><div className="mt-2"><StatusBadge status={s.status} /></div></div>
              <div className="bg-card border border-border/50 rounded-2xl p-5"><p className="text-xs font-bold text-foreground/50 uppercase tracking-wider">Period End</p><p className="mt-2 font-semibold text-foreground">{s.current_period_end ? new Date(s.current_period_end).toLocaleDateString() : "—"}</p></div>
            </div>

            <div className="bg-card border border-border/50 rounded-2xl p-5 mb-6">
              <h2 className="font-semibold text-foreground text-sm mb-4">Administrative Actions</h2>
              <div className="flex flex-wrap gap-3 items-end">
                <div className="flex items-end gap-2">
                  <select value={selectedPlanId} onChange={(e) => setSelectedPlanId(e.target.value)} className="px-3 py-2 bg-input border border-border/50 rounded-xl text-sm text-foreground">
                    <option value="">Change plan to…</option>
                    {plans.filter((p) => p.id !== s.plan?.id).map((p) => <option key={p.id} value={p.id}>{p.name} ({formatCurrency(p.price)})</option>)}
                  </select>
                  <button type="button" disabled={!selectedPlanId} onClick={() => setPendingAction("change-plan")} className="text-xs font-semibold text-primary px-3 py-2 rounded-lg bg-primary/10 border border-primary/20 hover:bg-primary/20 disabled:opacity-40 transition-all">Apply</button>
                </div>

                {s.status === "trial" && (
                  <div className="flex items-end gap-2">
                    <input type="number" min="1" max="365" value={extendDays} onChange={(e) => setExtendDays(e.target.value)} className="w-20 px-3 py-2 bg-input border border-border/50 rounded-xl text-sm text-foreground" />
                    <button type="button" onClick={() => setPendingAction("extend-trial")} className="text-xs font-semibold text-primary px-3 py-2 rounded-lg bg-primary/10 border border-primary/20 hover:bg-primary/20 transition-all">Extend Trial (days)</button>
                  </div>
                )}

                {s.status === "active" && (
                  <>
                    <input value={suspendReason} onChange={(e) => setSuspendReason(e.target.value)} placeholder="Suspend reason (optional)" className="px-3 py-2 bg-input border border-border/50 rounded-xl text-sm text-foreground placeholder:text-foreground/40 w-52" />
                    <button type="button" onClick={() => setPendingAction("suspend")} className="text-xs font-semibold text-red-500 px-3 py-2 rounded-lg bg-red-500/10 border border-red-500/20 hover:bg-red-500/20 transition-all">Suspend</button>
                    <button type="button" onClick={() => setPendingAction("cancel")} className="text-xs font-semibold text-foreground/60 px-3 py-2 rounded-lg bg-foreground/5 border border-border/50 hover:bg-foreground/10 transition-all">Cancel</button>
                  </>
                )}

                {["trial_expired", "expired", "suspended", "cancelled"].includes(s.status) && (
                  <button type="button" onClick={() => setPendingAction("activate")} className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 px-3 py-2 rounded-lg bg-emerald-500/10 border border-emerald-500/20 hover:bg-emerald-500/20 transition-all">Activate</button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 mb-6">
              <div className="bg-card border border-border/50 rounded-2xl overflow-hidden">
                <div className="px-5 py-4 border-b border-border/50 bg-input/30"><h2 className="font-semibold text-foreground text-sm">Payment History</h2></div>
                <div className="divide-y divide-border/50">
                  {s.payments.length === 0 && <p className="text-center py-8 text-foreground/40 text-xs">No payments yet.</p>}
                  {s.payments.map((p) => (
                    <div key={p.id} className="px-5 py-3 flex items-center justify-between text-sm">
                      <div><p className="text-foreground/80">{formatCurrency(p.amount)}</p><p className="text-xs text-foreground/40">{p.gateway_ref}</p></div>
                      <div className="text-right"><StatusBadge status={p.status} /><p className="text-xs text-foreground/40 mt-1">{new Date(p.created_at).toLocaleDateString()}</p></div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-card border border-border/50 rounded-2xl overflow-hidden">
                <div className="px-5 py-4 border-b border-border/50 bg-input/30"><h2 className="font-semibold text-foreground text-sm">Invoice History</h2></div>
                <div className="divide-y divide-border/50">
                  {s.invoices.length === 0 && <p className="text-center py-8 text-foreground/40 text-xs">No invoices yet.</p>}
                  {s.invoices.map((inv) => (
                    <div key={inv.id} className="px-5 py-3 flex items-center justify-between text-sm">
                      <div><p className="text-foreground/80">{inv.invoice_number}</p><p className="text-xs text-foreground/40">{formatCurrency(inv.total_amount)}</p></div>
                      <button
                        type="button"
                        onClick={() => void downloadInvoice(inv.id, inv.invoice_number)}
                        disabled={downloadingInvoiceId === inv.id}
                        className="text-xs font-semibold text-primary hover:underline disabled:opacity-50"
                      >
                        {downloadingInvoiceId === inv.id ? "Downloading…" : "Download"}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="bg-card border border-border/50 rounded-2xl overflow-hidden">
              <div className="px-5 py-4 border-b border-border/50 bg-input/30"><h2 className="font-semibold text-foreground text-sm">Audit History</h2></div>
              <div className="divide-y divide-border/50">
                {s.audit_history.length === 0 && <p className="text-center py-8 text-foreground/40 text-xs">No recorded actions yet.</p>}
                {s.audit_history.map((entry, i) => (
                  <div key={i} className="px-5 py-3 flex items-center justify-between text-sm">
                    <div><p className="text-foreground/80">{entry.description ?? entry.action}</p><p className="text-xs text-foreground/40">{entry.actor}</p></div>
                    <span className="text-xs text-foreground/40">{new Date(entry.created_at).toLocaleString()}</span>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}
      </div>

      <ConfirmDialog
        open={pendingAction !== null}
        title={
          pendingAction === "suspend" ? "Suspend this subscription?" :
          pendingAction === "activate" ? "Activate this subscription?" :
          pendingAction === "cancel" ? "Cancel this subscription?" :
          pendingAction === "extend-trial" ? "Extend this trial?" :
          "Change plan?"
        }
        message={
          pendingAction === "suspend" ? "The tenant loses access immediately. This is an admin-initiated block, distinct from the tenant's own cancellation." :
          pendingAction === "activate" ? "This grants a full new billing period WITHOUT collecting a payment — no Razorpay charge happens. Use only when payment was confirmed through another channel." :
          pendingAction === "cancel" ? "Access continues until the current billing period ends; this does not cut access immediately." :
          pendingAction === "extend-trial" ? `The trial deadline moves forward by ${extendDays} day(s).` :
          "This changes the tenant's plan immediately (no proration is charged or refunded)."
        }
        confirmLabel="Confirm"
        destructive={pendingAction === "suspend" || pendingAction === "cancel"}
        busy={busy}
        onConfirm={() => void runAction()}
        onCancel={() => setPendingAction(null)}
      />
    </Layout>
  );
}
