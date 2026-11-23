"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Layout from "@/components/Layout";
import ConfirmDialog from "@/components/ConfirmDialog";
import StatusBadge from "@/components/StatusBadge";
import { api, ApiResponse, PlanRecord } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatCurrency } from "@/lib/billingFormat";

type PlanForm = {
  name: string;
  price: string;
  billing_cycle: "monthly" | "yearly";
  seat_limit: string;
  features: string;
};

const emptyForm: PlanForm = { name: "", price: "", billing_cycle: "monthly", seat_limit: "", features: "" };

function featuresToText(features: PlanRecord["features"]): string {
  if (!features) return "";
  if (Array.isArray(features)) return features.join(", ");
  return Object.entries(features).filter(([, v]) => v).map(([k]) => k).join(", ");
}

function textToFeatures(text: string): Record<string, boolean> {
  const result: Record<string, boolean> = {};
  text.split(",").map((s) => s.trim()).filter(Boolean).forEach((key) => { result[key] = true; });
  return result;
}

export default function PlansPage() {
  const { isSuperAdmin, loading: authLoading } = useAuth();
  const router = useRouter();
  const [plans, setPlans] = useState<PlanRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const [creating, setCreating] = useState(false);
  const [createForm, setCreateForm] = useState<PlanForm>(emptyForm);
  const [saving, setSaving] = useState(false);

  const [editingPlan, setEditingPlan] = useState<PlanRecord | null>(null);
  const [editForm, setEditForm] = useState<PlanForm>(emptyForm);
  const [pendingAcknowledgment, setPendingAcknowledgment] = useState<{ count: number } | null>(null);

  const [togglingPlan, setTogglingPlan] = useState<PlanRecord | null>(null);
  const [busy, setBusy] = useState(false);

  const fetchPlans = useCallback(() => {
    setLoading(true);
    setError("");
    api.get<ApiResponse<PlanRecord[]>>("/admin/billing/plans")
      .then((res) => setPlans(res.data))
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load plans."))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!authLoading && !isSuperAdmin) { router.replace("/dashboard"); return; }
    if (!authLoading) fetchPlans();
  }, [authLoading, isSuperAdmin, router, fetchPlans]);

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    setSaving(true); setError(""); setMessage("");
    try {
      await api.post<ApiResponse<PlanRecord>>("/admin/billing/plans", {
        name: createForm.name.trim(),
        price: parseFloat(createForm.price),
        billing_cycle: createForm.billing_cycle,
        seat_limit: createForm.seat_limit ? parseInt(createForm.seat_limit, 10) : null,
        features: textToFeatures(createForm.features),
      });
      setMessage(`Plan "${createForm.name.trim()}" created.`);
      setCreateForm(emptyForm);
      setCreating(false);
      await fetchPlans();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create plan.");
    } finally {
      setSaving(false);
    }
  }

  function startEdit(plan: PlanRecord) {
    setEditingPlan(plan);
    setEditForm({
      name: plan.name,
      price: String(plan.price),
      billing_cycle: plan.billing_cycle,
      seat_limit: plan.seat_limit != null ? String(plan.seat_limit) : "",
      features: featuresToText(plan.features),
    });
    setPendingAcknowledgment(null);
    setError("");
  }

  function handleEditSubmit(e: FormEvent) {
    e.preventDefault();
    void submitEdit(false);
  }

  async function submitEdit(acknowledge = false) {
    if (!editingPlan) return;
    setSaving(true); setError("");
    try {
      await api.put<ApiResponse<PlanRecord>>(`/admin/billing/plans/${editingPlan.id}`, {
        name: editForm.name.trim(),
        price: parseFloat(editForm.price),
        billing_cycle: editForm.billing_cycle,
        seat_limit: editForm.seat_limit ? parseInt(editForm.seat_limit, 10) : null,
        features: textToFeatures(editForm.features),
        ...(acknowledge ? { acknowledge_existing_subscribers: true } : {}),
      });
      setMessage(`Plan "${editForm.name.trim()}" updated.`);
      setEditingPlan(null);
      setPendingAcknowledgment(null);
      await fetchPlans();
    } catch (err) {
      // The backend returns 422 with affected_subscriptions_count when a
      // price/billing_cycle change on a plan with existing subscribers
      // hasn't been acknowledged yet — surface that as a confirmation
      // rather than a plain error. api.ts's error only carries .message
      // (not the structured response body), so the count is recovered
      // from the message text, which always states it as "<N> subscription(s)".
      if (err instanceof Error && err.message.includes("no per-customer price lock")) {
        // We don't have the exact count from a thrown Error's message alone
        // in a structured way, so re-derive it defensively: the backend's
        // message always contains the count as the first number.
        const match = err.message.match(/(\d+) subscription/);
        setPendingAcknowledgment({ count: match ? parseInt(match[1], 10) : 0 });
      } else {
        setError(err instanceof Error ? err.message : "Failed to update plan.");
      }
    } finally {
      setSaving(false);
    }
  }

  async function confirmToggleStatus() {
    if (!togglingPlan) return;
    setBusy(true);
    try {
      await api.patch<ApiResponse<PlanRecord>>(`/admin/billing/plans/${togglingPlan.id}/status`, {});
      setMessage(`Plan "${togglingPlan.name}" ${togglingPlan.status === "active" ? "deactivated" : "activated"}.`);
      setTogglingPlan(null);
      await fetchPlans();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update plan status.");
      setTogglingPlan(null);
    } finally {
      setBusy(false);
    }
  }

  if (authLoading || !isSuperAdmin) return null;

  return (
    <Layout>
      <div className="p-4 sm:p-6 lg:p-8 bg-background min-h-screen max-w-6xl mx-auto">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-3xl font-bold text-foreground tracking-tight">Plans</h1>
            <p className="mt-1 text-foreground/60 text-sm">
              <Link href="/admin/billing" className="text-primary hover:underline">Billing</Link> / Plans
            </p>
          </div>
          <button type="button" onClick={() => { setCreating((c) => !c); setError(""); }} className="bg-primary hover:brightness-110 text-primary-foreground text-sm font-semibold px-4 py-2 rounded-xl transition-all">
            {creating ? "Cancel" : "+ New Plan"}
          </button>
        </div>

        {message && <div className="mb-4 rounded-xl border border-emerald-500/20 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-600 dark:text-emerald-400">{message}</div>}
        {error && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-500">
            <span>{error}</span>
            <button type="button" onClick={() => setError("")} className="font-semibold underline underline-offset-2">Dismiss</button>
          </div>
        )}

        {creating && (
          <form onSubmit={handleCreate} className="mb-6 bg-card border border-border/50 rounded-2xl p-5 space-y-3">
            <h2 className="font-semibold text-foreground text-sm">New Plan</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <input required value={createForm.name} onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })} placeholder="Plan name" className="px-3 py-2 bg-input border border-border/50 rounded-xl text-sm text-foreground placeholder:text-foreground/40" />
              <input required type="number" min="0" step="0.01" value={createForm.price} onChange={(e) => setCreateForm({ ...createForm, price: e.target.value })} placeholder="Price (INR)" className="px-3 py-2 bg-input border border-border/50 rounded-xl text-sm text-foreground placeholder:text-foreground/40" />
              <select value={createForm.billing_cycle} onChange={(e) => setCreateForm({ ...createForm, billing_cycle: e.target.value as "monthly" | "yearly" })} className="px-3 py-2 bg-input border border-border/50 rounded-xl text-sm text-foreground">
                <option value="monthly">Monthly</option>
                <option value="yearly">Yearly</option>
              </select>
              <input type="number" min="1" value={createForm.seat_limit} onChange={(e) => setCreateForm({ ...createForm, seat_limit: e.target.value })} placeholder="Seat limit (optional)" className="px-3 py-2 bg-input border border-border/50 rounded-xl text-sm text-foreground placeholder:text-foreground/40" />
              <input value={createForm.features} onChange={(e) => setCreateForm({ ...createForm, features: e.target.value })} placeholder="Features, comma-separated" className="px-3 py-2 bg-input border border-border/50 rounded-xl text-sm text-foreground placeholder:text-foreground/40" />
            </div>
            <button type="submit" disabled={saving} className="bg-primary hover:brightness-110 disabled:opacity-50 text-primary-foreground text-sm font-semibold px-4 py-2 rounded-xl transition-all">
              {saving ? "Creating…" : "Create Plan"}
            </button>
          </form>
        )}

        <div className="bg-card border border-border/50 rounded-2xl overflow-hidden shadow-sm">
          {loading ? (
            <div className="flex items-center justify-center py-16"><div className="w-5 h-5 border-2 border-primary border-t-transparent rounded-full animate-spin" /></div>
          ) : plans.length === 0 ? (
            <p className="text-center py-16 text-foreground/40 text-sm">No plans exist yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-sm">
                <thead className="bg-input/50 border-b border-border/50">
                  <tr>
                    <th className="text-left px-5 py-3 text-xs font-bold text-foreground/50 uppercase tracking-wider">Plan</th>
                    <th className="text-left px-5 py-3 text-xs font-bold text-foreground/50 uppercase tracking-wider">Price</th>
                    <th className="text-left px-5 py-3 text-xs font-bold text-foreground/50 uppercase tracking-wider">Seats</th>
                    <th className="text-left px-5 py-3 text-xs font-bold text-foreground/50 uppercase tracking-wider">Subscribers</th>
                    <th className="text-left px-5 py-3 text-xs font-bold text-foreground/50 uppercase tracking-wider">Status</th>
                    <th className="text-right px-5 py-3 text-xs font-bold text-foreground/50 uppercase tracking-wider">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {plans.map((plan) => (
                    <tr key={plan.id} className="hover:bg-input/30 transition-colors">
                      <td className="px-5 py-4"><span className="font-semibold text-foreground">{plan.name}</span><div className="text-xs text-foreground/40">{plan.slug}</div></td>
                      <td className="px-5 py-4 text-foreground/80">{formatCurrency(plan.price)} / {plan.billing_cycle}</td>
                      <td className="px-5 py-4 text-foreground/80">{plan.seat_limit ?? "Unlimited"}</td>
                      <td className="px-5 py-4 text-foreground/80">{plan.active_subscriptions_count ?? 0} active, {plan.trial_subscriptions_count ?? 0} trial</td>
                      <td className="px-5 py-4"><StatusBadge status={plan.status} /></td>
                      <td className="px-5 py-4 text-right space-x-2">
                        <button type="button" onClick={() => startEdit(plan)} className="text-xs font-semibold text-primary px-3 py-1.5 rounded-lg bg-primary/10 border border-primary/20 hover:bg-primary/20 transition-all">Edit</button>
                        <button type="button" onClick={() => setTogglingPlan(plan)} className="text-xs font-semibold text-foreground/60 hover:text-foreground px-3 py-1.5 rounded-lg bg-foreground/5 border border-border/50 hover:bg-foreground/10 transition-all">
                          {plan.status === "active" ? "Deactivate" : "Activate"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {editingPlan && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 z-50" onClick={() => setEditingPlan(null)}>
          <div role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()} className="bg-card rounded-2xl border border-border/50 shadow-2xl w-full max-w-lg">
            <div className="px-6 py-5 border-b border-border/50 bg-input/30 flex items-center justify-between">
              <h2 className="font-semibold text-foreground">Edit {editingPlan.name}</h2>
              <button type="button" onClick={() => setEditingPlan(null)} className="text-sm font-semibold text-foreground/50 hover:text-foreground">Close</button>
            </div>
            <form onSubmit={handleEditSubmit} className="p-6 space-y-3">
              {error && <div className="rounded-xl border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-500">{error}</div>}
              <input required value={editForm.name} onChange={(e) => setEditForm({ ...editForm, name: e.target.value })} placeholder="Plan name" className="w-full px-3 py-2 bg-input border border-border/50 rounded-xl text-sm text-foreground" />
              <div className="grid grid-cols-2 gap-3">
                <input required type="number" min="0" step="0.01" value={editForm.price} onChange={(e) => setEditForm({ ...editForm, price: e.target.value })} placeholder="Price" className="w-full px-3 py-2 bg-input border border-border/50 rounded-xl text-sm text-foreground" />
                <select value={editForm.billing_cycle} onChange={(e) => setEditForm({ ...editForm, billing_cycle: e.target.value as "monthly" | "yearly" })} className="w-full px-3 py-2 bg-input border border-border/50 rounded-xl text-sm text-foreground">
                  <option value="monthly">Monthly</option>
                  <option value="yearly">Yearly</option>
                </select>
              </div>
              <input type="number" min="1" value={editForm.seat_limit} onChange={(e) => setEditForm({ ...editForm, seat_limit: e.target.value })} placeholder="Seat limit (optional)" className="w-full px-3 py-2 bg-input border border-border/50 rounded-xl text-sm text-foreground" />
              <input value={editForm.features} onChange={(e) => setEditForm({ ...editForm, features: e.target.value })} placeholder="Features, comma-separated" className="w-full px-3 py-2 bg-input border border-border/50 rounded-xl text-sm text-foreground" />
              <p className="text-xs text-foreground/40">
                This plan currently has {(editingPlan.active_subscriptions_count ?? 0) + (editingPlan.trial_subscriptions_count ?? 0)} active/trial subscriber(s).
                Changing price or billing cycle affects what they pay on their next renewal — there is no per-customer price lock in this billing model.
              </p>
              <div className="flex justify-end gap-3 pt-2">
                <button type="button" onClick={() => setEditingPlan(null)} className="px-4 py-2 text-sm font-semibold text-foreground/70 border border-border/50 rounded-xl hover:bg-input">Cancel</button>
                <button type="submit" disabled={saving} className="bg-primary hover:brightness-110 disabled:opacity-50 text-primary-foreground text-sm font-semibold px-5 py-2 rounded-xl transition-all">
                  {saving ? "Saving…" : "Save Changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={pendingAcknowledgment !== null}
        title="This plan has existing subscribers"
        message={`${pendingAcknowledgment?.count ?? 0} subscription(s) currently reference this plan. There is no per-customer price lock — changing the price or billing cycle will change what they are charged on their next renewal. This affects real billing for existing tenants. Proceed?`}
        confirmLabel="Yes, apply the change"
        destructive
        busy={saving}
        onConfirm={() => void submitEdit(true)}
        onCancel={() => setPendingAcknowledgment(null)}
      />

      <ConfirmDialog
        open={togglingPlan !== null}
        title={togglingPlan?.status === "active" ? "Deactivate this plan?" : "Activate this plan?"}
        message={
          togglingPlan?.status === "active"
            ? `Deactivating "${togglingPlan?.name}" prevents new trials or plan switches to it. It does NOT affect any of its ${(togglingPlan?.active_subscriptions_count ?? 0)} existing active subscriber(s) — they keep running on it unchanged.`
            : `Reactivating "${togglingPlan?.name}" will make it available again for new trials and plan switches.`
        }
        confirmLabel={togglingPlan?.status === "active" ? "Deactivate" : "Activate"}
        destructive={togglingPlan?.status === "active"}
        busy={busy}
        onConfirm={confirmToggleStatus}
        onCancel={() => setTogglingPlan(null)}
      />
    </Layout>
  );
}
