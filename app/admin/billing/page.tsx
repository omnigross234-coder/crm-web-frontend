"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { FaArrowDown, FaArrowUp, FaCreditCard, FaFileInvoice, FaLayerGroup, FaSync } from "react-icons/fa";
import Layout from "@/components/Layout";
import { api, ApiResponse, BillingDashboardData, DashboardRangePreset } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatCurrency } from "@/lib/billingFormat";

const RANGE_OPTIONS: { value: DashboardRangePreset; label: string }[] = [
  { value: "today", label: "Today" },
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
  { value: "90d", label: "Last 90 days" },
  { value: "this_month", label: "This month" },
  { value: "previous_month", label: "Previous month" },
];

// Deliberately local, small copies of the KPI-card/delta pattern already
// used by PlatformDashboard.tsx (Phase 3) rather than extracting a shared
// component under time pressure — that component is already shipped and
// browser-QA'd; refactoring it now to share code with a second, differently
// -shaped dashboard carries more risk than the modest duplication below.
function Delta({ current, previous }: { current: number; previous: number }) {
  if (previous === 0 && current === 0) return null;
  if (previous === 0) {
    return <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-500"><FaArrowUp className="w-2.5 h-2.5" /> new</span>;
  }
  const pct = ((current - previous) / previous) * 100;
  const up = current >= previous;
  const label = Math.abs(pct) >= 999 ? `${(current / previous).toFixed(1)}x` : `${Math.abs(Math.round(pct)).toLocaleString()}%`;
  return (
    <span className={`inline-flex items-center gap-1 text-xs font-semibold ${up ? "text-emerald-500" : "text-red-500"}`}>
      {up ? <FaArrowUp className="w-2.5 h-2.5" /> : <FaArrowDown className="w-2.5 h-2.5" />}
      {label}
    </span>
  );
}

function KpiCard({ label, value, previous, loading }: { label: string; value: string | number; previous?: number; loading: boolean }) {
  return (
    <div className="h-full bg-card border border-border/50 rounded-2xl p-5 shadow-sm">
      <p className="text-xs font-bold text-foreground/60 uppercase tracking-wider">{label}</p>
      {loading ? (
        <div className="mt-3 h-8 w-20 rounded-lg bg-input/60 animate-pulse" />
      ) : (
        <div className="mt-2 flex items-baseline gap-2">
          <p className="text-2xl font-bold text-foreground">{typeof value === "number" ? value.toLocaleString() : value}</p>
          {typeof value === "number" && typeof previous === "number" && <Delta current={value} previous={previous} />}
        </div>
      )}
    </div>
  );
}

function tooltipStyle(): React.CSSProperties {
  return { background: "var(--card)", border: "1px solid var(--border)", borderRadius: 12, color: "var(--foreground)", fontSize: 12 };
}

const CHART_COLORS = ["#206B6E", "#4BC3C4", "#ef4444"];

export default function BillingDashboardPage() {
  const { isSuperAdmin, loading: authLoading } = useAuth();
  const [preset, setPreset] = useState<DashboardRangePreset>("30d");
  const [data, setData] = useState<BillingDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const fetchDashboard = useCallback(() => {
    setLoading(true);
    setError("");
    api.get<ApiResponse<BillingDashboardData>>(`/admin/billing/dashboard?range=${preset}`)
      .then((res) => setData(res.data))
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load billing dashboard."))
      .finally(() => setLoading(false));
  }, [preset]);

  useEffect(() => {
    if (!authLoading && !isSuperAdmin) return;
    if (!authLoading) fetchDashboard();
  }, [authLoading, isSuperAdmin, fetchDashboard]);

  if (authLoading) return null;
  if (!isSuperAdmin) {
    return <Layout><div className="p-8 text-center text-foreground/60">Super Admin access required.</div></Layout>;
  }

  const overview = data?.overview;
  const period = data?.period;

  return (
    <Layout>
      <div className="p-4 sm:p-6 lg:p-8 bg-background min-h-screen max-w-[1600px] mx-auto">
        <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold text-foreground tracking-tight">Billing Control Center</h1>
            <p className="mt-1 text-foreground/60 text-sm">{data ? data.range.label : "Platform billing overview"}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/admin/billing/plans" className="px-3 py-2 rounded-xl bg-input border border-border/50 text-sm font-semibold text-foreground/70 hover:text-primary transition-all flex items-center gap-2"><FaLayerGroup className="w-3.5 h-3.5" /> Plans</Link>
            <Link href="/admin/billing/subscriptions" className="px-3 py-2 rounded-xl bg-input border border-border/50 text-sm font-semibold text-foreground/70 hover:text-primary transition-all">Subscriptions</Link>
            <Link href="/admin/billing/payments" className="px-3 py-2 rounded-xl bg-input border border-border/50 text-sm font-semibold text-foreground/70 hover:text-primary transition-all flex items-center gap-2"><FaCreditCard className="w-3.5 h-3.5" /> Payments</Link>
            <Link href="/admin/billing/invoices" className="px-3 py-2 rounded-xl bg-input border border-border/50 text-sm font-semibold text-foreground/70 hover:text-primary transition-all flex items-center gap-2"><FaFileInvoice className="w-3.5 h-3.5" /> Invoices</Link>
            <select value={preset} onChange={(e) => setPreset(e.target.value as DashboardRangePreset)} className="px-3 py-2 bg-input border border-border/50 rounded-xl text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40">
              {RANGE_OPTIONS.map((opt) => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
            </select>
            <button type="button" onClick={fetchDashboard} disabled={loading} className="p-2.5 rounded-xl bg-input border border-border/50 text-foreground/70 hover:text-primary transition-all disabled:opacity-50" aria-label="Refresh">
              <FaSync className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            </button>
          </div>
        </div>

        {error && (
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-500/20 bg-red-500/10 px-5 py-4 text-sm font-medium text-red-500">
            <span>{error}</span>
            <button type="button" onClick={fetchDashboard} className="font-semibold underline underline-offset-2">Retry</button>
          </div>
        )}

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
          <KpiCard label="Active Subscriptions" value={overview?.active_subscriptions ?? 0} loading={loading && !overview} />
          <KpiCard label="Trial Subscriptions" value={overview?.trial_subscriptions ?? 0} loading={loading && !overview} />
          <KpiCard label="Expiring (30d)" value={overview?.expiring_subscriptions_30d ?? 0} loading={loading && !overview} />
          <KpiCard label="Expiring Trials (7d)" value={overview?.expiring_trials_7d ?? 0} loading={loading && !overview} />
          <KpiCard
            label="Revenue in Period"
            value={period ? formatCurrency(period.revenue.amount_in_period, period.revenue.currency) : "—"}
            previous={period?.revenue.amount_in_previous_period}
            loading={loading && !period}
          />
          <KpiCard label="Successful Payments" value={period?.successful_payments_count ?? 0} loading={loading && !period} />
          <KpiCard label="Failed Payments" value={period?.failed_payments_count ?? 0} loading={loading && !period} />
          <KpiCard label="Recently Renewed" value={period?.recently_renewed_count ?? 0} loading={loading && !period} />
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 mb-6">
          <div className="bg-card border border-border/50 rounded-2xl shadow-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-border/50 bg-input/30"><h2 className="font-bold text-foreground text-sm">Revenue Trend</h2></div>
            <div className="p-5">
              <ResponsiveContainer width="100%" height={220}>
                <AreaChart data={period?.revenue_trend ?? []}>
                  <defs>
                    <linearGradient id="billingRevenueFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={CHART_COLORS[0]} stopOpacity={0.35} />
                      <stop offset="95%" stopColor={CHART_COLORS[0]} stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis dataKey="date" tick={{ fontSize: 11, fill: "var(--foreground)" }} tickLine={false} axisLine={{ stroke: "var(--border)" }} />
                  <YAxis tick={{ fontSize: 11, fill: "var(--foreground)" }} tickLine={false} axisLine={false} allowDecimals={false} />
                  <Tooltip contentStyle={tooltipStyle()} formatter={((v: number) => formatCurrency(v)) as never} />
                  <Area type="monotone" dataKey="amount" name="Revenue" stroke={CHART_COLORS[0]} fill="url(#billingRevenueFill)" strokeWidth={2} isAnimationActive={false} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="bg-card border border-border/50 rounded-2xl shadow-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-border/50 bg-input/30"><h2 className="font-bold text-foreground text-sm">Payment Success / Failure Trend</h2></div>
            <div className="p-5">
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={period?.payment_trend ?? []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis dataKey="date" tick={{ fontSize: 11, fill: "var(--foreground)" }} tickLine={false} axisLine={{ stroke: "var(--border)" }} />
                  <YAxis tick={{ fontSize: 11, fill: "var(--foreground)" }} tickLine={false} axisLine={false} allowDecimals={false} />
                  <Tooltip contentStyle={tooltipStyle()} />
                  <Bar dataKey="successful" name="Successful" fill={CHART_COLORS[0]} isAnimationActive={false} radius={[4, 4, 0, 0]} />
                  <Bar dataKey="failed" name="Failed" fill={CHART_COLORS[2]} isAnimationActive={false} radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
          <div className="bg-card border border-border/50 rounded-2xl shadow-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-border/50 bg-input/30"><h2 className="font-bold text-foreground text-sm">Subscriptions by Plan</h2></div>
            <div className="p-5 space-y-2">
              {(overview?.subscriptions_by_plan ?? []).map((row) => (
                <div key={row.plan_id} className="flex items-center justify-between text-sm px-1">
                  <span className="text-foreground/80">{row.plan_name} <span className="text-foreground/40">({formatCurrency(row.price)}/{row.billing_cycle})</span></span>
                  <span className="font-semibold text-foreground">{row.active_count} active, {row.trial_count} trial</span>
                </div>
              ))}
              {overview && overview.subscriptions_by_plan.length === 0 && <p className="text-xs text-foreground/40 text-center py-4">No plans have any subscribers yet.</p>}
            </div>
          </div>

          <div className="bg-card border border-border/50 rounded-2xl shadow-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-border/50 bg-input/30"><h2 className="font-bold text-foreground text-sm">Recent Billing Activity</h2></div>
            <div className="divide-y divide-border/50">
              {(data?.recent_billing_activity ?? []).map((entry, i) => (
                <div key={i} className="px-5 py-2.5 flex items-center justify-between gap-3 text-sm">
                  <div className="min-w-0">
                    <p className="text-foreground/80 truncate">{entry.description ?? entry.action}</p>
                    <p className="text-xs text-foreground/40">{entry.actor}{entry.client_name ? ` · ${entry.client_name}` : ""}</p>
                  </div>
                  <span className="text-xs text-foreground/40 whitespace-nowrap">{new Date(entry.created_at).toLocaleString()}</span>
                </div>
              ))}
              {data && data.recent_billing_activity.length === 0 && <p className="text-xs text-foreground/40 text-center py-8">No billing activity in this period.</p>}
            </div>
          </div>
        </div>
      </div>
    </Layout>
  );
}
