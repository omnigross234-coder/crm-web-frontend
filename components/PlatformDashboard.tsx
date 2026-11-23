"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import {
  FaArrowDown, FaArrowUp, FaCheckCircle, FaCloudDownloadAlt,
  FaExclamationTriangle, FaHistory, FaSync,
} from "react-icons/fa";
import {
  api, ApiResponse, AuditLogListResponse, BackupEntry,
  DashboardRangePreset, PlatformDashboardData,
} from "@/lib/api";

const RANGE_OPTIONS: { value: DashboardRangePreset; label: string }[] = [
  { value: "today", label: "Today" },
  { value: "yesterday", label: "Yesterday" },
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
  { value: "90d", label: "Last 90 days" },
  { value: "this_month", label: "This month" },
  { value: "previous_month", label: "Previous month" },
  { value: "custom", label: "Custom range" },
];

// Fixed brand-aligned palette (matches the teal gradient used elsewhere,
// e.g. Layout.tsx's avatar gradient) rather than reading CSS custom
// properties into JS — recharts needs concrete color values for SVG
// fill/stroke, and this set reads clearly on both light and dark
// backgrounds without extra theme-detection logic.
const CHART_COLORS = ["#206B6E", "#4BC3C4", "#d97706", "#7c3aed", "#ef4444", "#64748b", "#0ea5e9"];

const STATUS_LABELS: Record<string, string> = {
  new: "New", interested: "Interested", followup: "Follow-up", demo: "Demo",
  converted: "Converted", closed: "Closed", not_interested: "Not Interested",
};

function formatCurrency(amount: number, currency: string) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency, maximumFractionDigits: 0 }).format(amount);
}

function tooltipStyle(): React.CSSProperties {
  return {
    background: "var(--card)",
    border: "1px solid var(--border)",
    borderRadius: 12,
    color: "var(--foreground)",
    fontSize: 12,
  };
}

// Phase 3 Browser QA fix: a tiny comparison-period baseline (e.g. 130
// leads in the prior period vs 651,712 in the current one, because a
// bulk import landed entirely inside the selected window) produces a
// mathematically correct but unreadable raw percentage like "501217%".
// Above this threshold, show a "5013.2x" multiplier instead — still
// exact, just legible — and always expose the untruncated real numbers
// via the title tooltip so nothing is hidden, only reformatted.
const EXTREME_DELTA_THRESHOLD_PCT = 999;

function Delta({ current, previous }: { current: number; previous: number }) {
  if (previous === 0 && current === 0) return null;
  if (previous === 0) {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-500" title={`${current.toLocaleString()} now vs 0 in the prior period`}>
        <FaArrowUp className="w-2.5 h-2.5" /> new
      </span>
    );
  }
  const pct = ((current - previous) / previous) * 100;
  const up = current >= previous;
  const title = `${current.toLocaleString()} vs ${previous.toLocaleString()} in the prior period (${pct >= 0 ? "+" : ""}${Math.round(pct).toLocaleString()}%)`;
  const label = Math.abs(pct) >= EXTREME_DELTA_THRESHOLD_PCT
    ? `${(current / previous).toFixed(1)}x`
    : `${Math.abs(Math.round(pct)).toLocaleString()}%`;
  return (
    <span className={`inline-flex items-center gap-1 text-xs font-semibold ${up ? "text-emerald-500" : "text-red-500"}`} title={title}>
      {up ? <FaArrowUp className="w-2.5 h-2.5" /> : <FaArrowDown className="w-2.5 h-2.5" />}
      {label}
    </span>
  );
}

function KpiCard({
  label, value, previous, href, loading,
}: {
  label: string; value: number | string; previous?: number; href?: string; loading: boolean;
}) {
  const body = (
    <div className="h-full bg-card border border-border/50 rounded-2xl p-5 shadow-sm hover:border-primary/40 transition-all">
      <p className="text-xs font-bold text-foreground/60 uppercase tracking-wider">{label}</p>
      {loading ? (
        <div className="mt-3 h-8 w-20 rounded-lg bg-input/60 animate-pulse" />
      ) : (
        <div className="mt-2 flex items-baseline gap-2">
          <p className="text-2xl font-bold text-foreground">{typeof value === "number" ? value.toLocaleString() : value}</p>
          {typeof value === "number" && typeof previous === "number" && (
            <Delta current={value} previous={previous} />
          )}
        </div>
      )}
    </div>
  );
  return href ? <Link href={href} className="block hover:-translate-y-0.5 transition-transform">{body}</Link> : body;
}

function SectionCard({
  title, action, loading, error, onRetry, empty, children,
}: {
  title: string; action?: React.ReactNode; loading: boolean; error: string; onRetry: () => void;
  empty?: boolean; children: React.ReactNode;
}) {
  return (
    <div className="bg-card border border-border/50 rounded-2xl shadow-sm overflow-hidden flex flex-col">
      <div className="px-5 py-4 border-b border-border/50 bg-input/30 flex items-center justify-between gap-3">
        <h2 className="font-bold text-foreground text-sm">{title}</h2>
        {action}
      </div>
      <div className="p-5 flex-1 min-h-[180px]">
        {loading ? (
          <div className="h-full flex items-center justify-center py-8">
            <div className="w-5 h-5 border-2 border-primary border-t-transparent rounded-full animate-spin" />
          </div>
        ) : error ? (
          <div className="flex flex-col items-center justify-center gap-2 py-8 text-center">
            <p className="text-xs text-foreground/50">{error}</p>
            <button type="button" onClick={onRetry} className="text-xs font-semibold text-primary underline underline-offset-2">
              Retry
            </button>
          </div>
        ) : empty ? (
          <p className="text-xs text-foreground/40 text-center py-8">No data for this period.</p>
        ) : (
          children
        )}
      </div>
    </div>
  );
}

export default function PlatformDashboard() {
  const [preset, setPreset] = useState<DashboardRangePreset>("30d");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [appliedCustom, setAppliedCustom] = useState<{ from: string; to: string } | null>(null);

  const [data, setData] = useState<PlatformDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  const [auditEntries, setAuditEntries] = useState<{ action: string; description: string | null; actor: string; created_at: string }[]>([]);
  const [auditError, setAuditError] = useState("");
  const [auditLoading, setAuditLoading] = useState(true);

  const [backups, setBackups] = useState<BackupEntry[]>([]);
  const [backupsError, setBackupsError] = useState("");
  const [backupsLoading, setBackupsLoading] = useState(true);

  const requestSeq = useRef(0);

  // Phase 3 Browser QA fix: the pie chart's outer text labels ("Interested:
  // 93452", etc.) overlap/clip on narrow viewports (confirmed at 390px) —
  // there simply isn't room for 7 radiating labels around a small donut.
  // Below this width, the labels are dropped and the Tooltip (tap/hover)
  // is the only label source, matching how the same chart already behaves
  // for anyone who taps a slice on any screen size.
  const [isNarrowViewport, setIsNarrowViewport] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 480px)");
    setIsNarrowViewport(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setIsNarrowViewport(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const fetchDashboard = useCallback(() => {
    const seq = ++requestSeq.current;
    setLoading(true);
    setError("");

    const params = new URLSearchParams({ range: preset });
    if (preset === "custom" && appliedCustom) {
      params.set("from", appliedCustom.from);
      params.set("to", appliedCustom.to);
    }

    api.get<ApiResponse<PlatformDashboardData>>(`/dashboard/platform?${params.toString()}`)
      .then((res) => {
        // Ignore a response that resolved after a newer request was already fired.
        if (seq !== requestSeq.current) return;
        setData(res.data);
        setLastUpdated(new Date());
      })
      .catch((err) => {
        if (seq !== requestSeq.current) return;
        setError(err instanceof Error ? err.message : "Failed to load platform dashboard.");
      })
      .finally(() => {
        if (seq === requestSeq.current) setLoading(false);
      });
  }, [preset, appliedCustom]);

  useEffect(() => {
    if (preset === "custom" && !appliedCustom) return;
    fetchDashboard();
  }, [fetchDashboard, preset, appliedCustom]);

  const fetchAudit = useCallback(() => {
    setAuditLoading(true);
    setAuditError("");
    api.get<AuditLogListResponse>("/audit-logs?per_page=6&sort_by=created_at&sort_dir=desc")
      .then((res) => setAuditEntries(res.data.map((entry) => ({
        action: entry.action,
        description: entry.description,
        actor: entry.actor ? entry.actor.name : "System",
        created_at: entry.created_at,
      }))))
      .catch((err) => setAuditError(err instanceof Error ? err.message : "Failed to load recent activity."))
      .finally(() => setAuditLoading(false));
  }, []);

  const fetchBackups = useCallback(() => {
    setBackupsLoading(true);
    setBackupsError("");
    api.get<ApiResponse<BackupEntry[]>>("/backup/list")
      .then((res) => setBackups(res.data))
      .catch((err) => setBackupsError(err instanceof Error ? err.message : "Failed to load backup status."))
      .finally(() => setBackupsLoading(false));
  }, []);

  useEffect(() => {
    fetchAudit();
    fetchBackups();
  }, [fetchAudit, fetchBackups]);

  function applyCustomRange(e: React.FormEvent) {
    e.preventDefault();
    if (!customFrom || !customTo) return;
    setAppliedCustom({ from: customFrom, to: customTo });
  }

  const overview = data?.platform_overview;
  const subs = data?.subscription_overview;
  const leadActivity = data?.lead_activity;
  const callActivity = data?.call_followup_activity;
  const tenantActivity = data?.tenant_activity;

  const alerts = useMemo(() => {
    if (!data) return [];
    const list: { severity: "warning" | "critical"; message: string; href?: string }[] = [];
    if (subs && subs.expiring_trials_7d > 0) {
      list.push({ severity: "warning", message: `${subs.expiring_trials_7d} trial${subs.expiring_trials_7d === 1 ? "" : "s"} expiring within 7 days.`, href: "/admin/clients" });
    }
    if (subs && subs.expiring_subscriptions_30d > 0) {
      list.push({ severity: "warning", message: `${subs.expiring_subscriptions_30d} subscription${subs.expiring_subscriptions_30d === 1 ? "" : "s"} renewing within 30 days.`, href: "/admin/clients" });
    }
    if (callActivity && callActivity.followups_overdue > 0) {
      list.push({ severity: "warning", message: `${callActivity.followups_overdue} follow-up${callActivity.followups_overdue === 1 ? "" : "s"} overdue platform-wide.` });
    }
    if (backups.length > 0) {
      const latest = new Date(backups[0].modified.replace(" ", "T"));
      const hoursSince = (Date.now() - latest.getTime()) / 36e5;
      if (hoursSince > 30) {
        list.push({ severity: "critical", message: `Last successful backup was ${Math.round(hoursSince)}h ago (expected daily).`, href: "/admin/backups" });
      }
    } else if (!backupsLoading && !backupsError) {
      list.push({ severity: "critical", message: "No backups found.", href: "/admin/backups" });
    }
    return list;
  }, [data, subs, callActivity, backups, backupsLoading, backupsError]);

  return (
    <div className="p-4 sm:p-6 lg:p-8 bg-background min-h-screen max-w-[1600px] mx-auto">
      {/* Header */}
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-foreground tracking-tight">Platform Command Center</h1>
          <p className="mt-1 text-foreground/60 text-sm">
            {data ? `${data.range.label} vs. the equivalent prior period` : "Platform-wide overview"}
            {lastUpdated && <span className="text-foreground/40"> · updated {lastUpdated.toLocaleTimeString()}</span>}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={preset}
            onChange={(e) => { setPreset(e.target.value as DashboardRangePreset); setAppliedCustom(null); }}
            className="px-3 py-2 bg-input border border-border/50 rounded-xl text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
          >
            {RANGE_OPTIONS.map((opt) => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
          </select>
          <button
            type="button"
            onClick={fetchDashboard}
            disabled={loading}
            className="p-2.5 rounded-xl bg-input border border-border/50 text-foreground/70 hover:text-primary hover:border-primary/40 transition-all disabled:opacity-50"
            title="Refresh"
            aria-label="Refresh dashboard"
          >
            <FaSync className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {preset === "custom" && (
        <form onSubmit={applyCustomRange} className="mb-6 flex flex-wrap items-end gap-3 bg-card border border-border/50 rounded-2xl p-4">
          <div>
            <label className="block text-xs font-semibold text-foreground/50 uppercase tracking-wider mb-1">From</label>
            <input type="date" required value={customFrom} onChange={(e) => setCustomFrom(e.target.value)} className="px-3 py-2 bg-input border border-border/50 rounded-xl text-sm text-foreground" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-foreground/50 uppercase tracking-wider mb-1">To</label>
            <input type="date" required value={customTo} onChange={(e) => setCustomTo(e.target.value)} className="px-3 py-2 bg-input border border-border/50 rounded-xl text-sm text-foreground" />
          </div>
          <button type="submit" className="bg-primary text-primary-foreground text-sm font-semibold px-4 py-2 rounded-xl hover:brightness-110 transition-all">Apply</button>
        </form>
      )}

      {error && (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-500/20 bg-red-500/10 px-5 py-4 text-sm font-medium text-red-500">
          <span>{error}</span>
          <button type="button" onClick={fetchDashboard} className="font-semibold underline underline-offset-2">Retry</button>
        </div>
      )}

      {/* Alerts */}
      <div className="mb-6 bg-card border border-border/50 rounded-2xl shadow-sm p-4">
        <div className="flex items-center gap-2 mb-2">
          <FaExclamationTriangle className="w-3.5 h-3.5 text-amber-500" />
          <h2 className="font-bold text-foreground text-sm">Alerts</h2>
        </div>
        {alerts.length === 0 ? (
          <p className="text-xs text-foreground/40">No active alerts.</p>
        ) : (
          <ul className="space-y-1.5">
            {alerts.map((alert, i) => {
              const row = (
                <div className={`flex items-center gap-2 text-xs font-medium px-3 py-2 rounded-xl ${alert.severity === "critical" ? "bg-red-500/10 text-red-500" : "bg-amber-500/10 text-amber-600 dark:text-amber-400"}`}>
                  <FaExclamationTriangle className="w-3 h-3 flex-shrink-0" />
                  {alert.message}
                </div>
              );
              return alert.href ? <li key={i}><Link href={alert.href}>{row}</Link></li> : <li key={i}>{row}</li>;
            })}
          </ul>
        )}
      </div>

      {/* KPI grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 xl:grid-cols-6 gap-4 mb-6">
        <KpiCard label="Total Clients" value={overview?.total_clients ?? 0} loading={loading && !overview} href="/admin/clients" />
        <KpiCard label="Active Clients" value={overview?.active_clients ?? 0} loading={loading && !overview} href="/admin/clients" />
        <KpiCard label="Trial Clients" value={overview?.trial_clients ?? 0} loading={loading && !overview} href="/admin/clients" />
        <KpiCard label="Total Users" value={overview?.total_users ?? 0} loading={loading && !overview} href="/admin/users" />
        <KpiCard label="Total Leads" value={overview?.total_leads ?? 0} loading={loading && !overview} />
        <KpiCard
          label="Leads in Period"
          value={overview?.leads_in_period ?? 0}
          previous={overview?.leads_in_previous_period}
          loading={loading && !overview}
          href="/leads"
        />
        <KpiCard
          label="Calls in Period"
          value={overview?.calls_in_period ?? 0}
          previous={overview?.calls_in_previous_period}
          loading={loading && !overview}
        />
        <KpiCard
          label="Follow-ups in Period"
          value={overview?.followups_in_period ?? 0}
          previous={overview?.followups_in_previous_period}
          loading={loading && !overview}
        />
        <KpiCard label="Active Subscriptions" value={subs?.active_subscriptions ?? 0} loading={loading && !subs} />
        <KpiCard
          label="Revenue in Period"
          value={subs ? formatCurrency(subs.revenue.amount_in_period, subs.revenue.currency) : "—"}
          previous={subs?.revenue.amount_in_previous_period}
          loading={loading && !subs}
        />
        <KpiCard
          label="Conversion Rate"
          value={leadActivity?.conversion_rate != null ? `${(leadActivity.conversion_rate * 100).toFixed(1)}%` : "—"}
          loading={loading && !leadActivity}
        />
        <KpiCard label="Overdue Follow-ups" value={callActivity?.followups_overdue ?? 0} loading={loading && !callActivity} />
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 mb-6">
        <SectionCard title="Lead Creation Trend" loading={loading && !leadActivity} error="" onRetry={fetchDashboard} empty={!!leadActivity && leadActivity.trend.length === 0}>
          <ResponsiveContainer width="100%" height={220}>
            <AreaChart data={leadActivity?.trend ?? []}>
              <defs>
                <linearGradient id="leadTrendFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={CHART_COLORS[0]} stopOpacity={0.35} />
                  <stop offset="95%" stopColor={CHART_COLORS[0]} stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis dataKey="date" tick={{ fontSize: 11, fill: "var(--foreground)" }} tickLine={false} axisLine={{ stroke: "var(--border)" }} />
              <YAxis tick={{ fontSize: 11, fill: "var(--foreground)" }} tickLine={false} axisLine={false} allowDecimals={false} />
              <Tooltip contentStyle={tooltipStyle()} />
              <Area type="monotone" dataKey="count" name="Leads" stroke={CHART_COLORS[0]} fill="url(#leadTrendFill)" strokeWidth={2} isAnimationActive={false} />
            </AreaChart>
          </ResponsiveContainer>
        </SectionCard>

        <SectionCard title="Call Activity Trend" loading={loading && !callActivity} error="" onRetry={fetchDashboard} empty={!!callActivity && callActivity.call_trend.length === 0}>
          <ResponsiveContainer width="100%" height={220}>
            <AreaChart data={callActivity?.call_trend ?? []}>
              <defs>
                <linearGradient id="callTrendFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={CHART_COLORS[1]} stopOpacity={0.35} />
                  <stop offset="95%" stopColor={CHART_COLORS[1]} stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis dataKey="date" tick={{ fontSize: 11, fill: "var(--foreground)" }} tickLine={false} axisLine={{ stroke: "var(--border)" }} />
              <YAxis tick={{ fontSize: 11, fill: "var(--foreground)" }} tickLine={false} axisLine={false} allowDecimals={false} />
              <Tooltip contentStyle={tooltipStyle()} />
              <Area type="monotone" dataKey="count" name="Calls" stroke={CHART_COLORS[1]} fill="url(#callTrendFill)" strokeWidth={2} isAnimationActive={false} />
            </AreaChart>
          </ResponsiveContainer>
        </SectionCard>

        <SectionCard title="Lead Status Distribution" loading={loading && !leadActivity} error="" onRetry={fetchDashboard} empty={!!leadActivity && leadActivity.status_distribution.length === 0}>
          <ResponsiveContainer width="100%" height={220}>
            <PieChart>
              <Pie
                data={leadActivity?.status_distribution ?? []}
                dataKey="count"
                nameKey="status"
                innerRadius={50}
                outerRadius={80}
                paddingAngle={2}
                label={isNarrowViewport ? false : (props: unknown) => {
                  const { status, count } = props as { status: string; count: number };
                  return `${STATUS_LABELS[status] ?? status}: ${count}`;
                }}
                labelLine={!isNarrowViewport}
                isAnimationActive={false}
              >
                {(leadActivity?.status_distribution ?? []).map((entry, i) => (
                  <Cell key={entry.status} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                ))}
              </Pie>
              <Tooltip
                contentStyle={tooltipStyle()}
                formatter={((value: number, _name: unknown, item: unknown) => {
                  const status = (item as { payload?: { status?: string } })?.payload?.status;
                  return [value, (status && STATUS_LABELS[status]) ?? status ?? ""] as [number, string];
                }) as never}
              />
            </PieChart>
          </ResponsiveContainer>
        </SectionCard>

        <SectionCard title="Subscription Status" loading={loading && !subs} error="" onRetry={fetchDashboard} empty={!!subs && subs.status_distribution.length === 0}>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={subs?.status_distribution ?? []} layout="vertical" margin={{ left: 16 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" horizontal={false} />
              <XAxis type="number" tick={{ fontSize: 11, fill: "var(--foreground)" }} allowDecimals={false} axisLine={false} tickLine={false} />
              <YAxis type="category" dataKey="status" tick={{ fontSize: 11, fill: "var(--foreground)" }} width={90} axisLine={false} tickLine={false} />
              <Tooltip contentStyle={tooltipStyle()} />
              <Bar dataKey="count" fill={CHART_COLORS[0]} radius={[0, 6, 6, 0]} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </SectionCard>
      </div>

      {/* Tenant tables + activity */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5 mb-6">
        <SectionCard
          title="Top Tenants by Lead Volume"
          loading={loading && !tenantActivity}
          error=""
          onRetry={fetchDashboard}
          empty={!!tenantActivity && tenantActivity.most_active.length === 0}
          action={<Link href="/admin/clients" className="text-xs font-semibold text-primary hover:brightness-110">Manage clients →</Link>}
        >
          <div className="space-y-2">
            {(tenantActivity?.most_active ?? []).map((t) => (
              <div key={t.client_id} className="flex items-center justify-between text-sm px-1">
                <span className="text-foreground/80 truncate">{t.client_name}</span>
                <span className="font-semibold text-foreground">{t.count}</span>
              </div>
            ))}
          </div>
        </SectionCard>

        <SectionCard
          title="Recently Active Tenants"
          loading={loading && !tenantActivity}
          error=""
          onRetry={fetchDashboard}
          empty={!!tenantActivity && tenantActivity.recently_active.length === 0}
        >
          <div className="space-y-2">
            {(tenantActivity?.recently_active ?? []).map((t) => (
              <div key={t.client_id} className="flex items-center justify-between text-sm px-1">
                <span className="text-foreground/80 truncate">{t.client_name}</span>
                <span className="text-xs text-foreground/50">{new Date(t.last_activity_at).toLocaleDateString()}</span>
              </div>
            ))}
          </div>
        </SectionCard>

        <SectionCard
          title="Inactive Tenants (this period)"
          loading={loading && !tenantActivity}
          error=""
          onRetry={fetchDashboard}
          empty={!!tenantActivity && tenantActivity.inactive_in_period.length === 0}
        >
          <div className="space-y-2">
            {(tenantActivity?.inactive_in_period ?? []).map((t) => (
              <div key={t.client_id} className="flex items-center gap-2 text-sm px-1">
                <FaExclamationTriangle className="w-3 h-3 text-amber-500 flex-shrink-0" />
                <span className="text-foreground/80 truncate">{t.client_name}</span>
              </div>
            ))}
          </div>
        </SectionCard>
      </div>

      {/* Recent activity + system status */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <SectionCard
          title="Recent Admin Activity"
          loading={auditLoading}
          error={auditError}
          onRetry={fetchAudit}
          empty={auditEntries.length === 0}
          action={<Link href="/admin/audit-logs" className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:brightness-110"><FaHistory className="w-3 h-3" /> View all</Link>}
        >
          <div className="divide-y divide-border/50">
            {auditEntries.map((entry, i) => (
              <div key={i} className="py-2.5 first:pt-0 flex items-center justify-between gap-3 text-sm">
                <div className="min-w-0">
                  <p className="text-foreground/80 truncate">{entry.description ?? entry.action}</p>
                  <p className="text-xs text-foreground/40">{entry.actor}</p>
                </div>
                <span className="text-xs text-foreground/40 whitespace-nowrap">{new Date(entry.created_at).toLocaleString()}</span>
              </div>
            ))}
          </div>
        </SectionCard>

        <SectionCard
          title="Backup Status"
          loading={backupsLoading}
          error={backupsError}
          onRetry={fetchBackups}
          empty={backups.length === 0}
          action={<Link href="/admin/backups" className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:brightness-110"><FaCloudDownloadAlt className="w-3 h-3" /> Manage backups →</Link>}
        >
          {backups.length > 0 && (
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-500 flex items-center justify-center">
                <FaCheckCircle className="w-4 h-4" />
              </div>
              <div>
                <p className="text-sm font-semibold text-foreground">Last backup: {backups[0].name}</p>
                <p className="text-xs text-foreground/50">{new Date(backups[0].modified.replace(" ", "T")).toLocaleString()}</p>
              </div>
            </div>
          )}
          <div className="space-y-1.5">
            {backups.slice(0, 5).map((b) => (
              <div key={b.name} className="flex items-center justify-between text-xs text-foreground/60 px-1">
                <span className="truncate">{b.name}</span>
                <span>{(b.size / (1024 * 1024)).toFixed(1)} MB</span>
              </div>
            ))}
          </div>
        </SectionCard>
      </div>
    </div>
  );
}
