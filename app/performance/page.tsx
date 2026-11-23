"use client";
import { useEffect, useRef, useState, useCallback, useMemo } from "react";
import {
  FaCheck,
  FaChevronLeft,
  FaChevronRight,
  FaPhoneAlt,
  FaPhoneSlash,
  FaSyncAlt,
  FaTimes,
  FaTrophy,
  FaPhone,
  FaClock,
  FaArrowUp,
  FaArrowDown,
} from "react-icons/fa";
import Layout from "@/components/Layout";
import { api, ApiResponse, CallReportResponse, ExecutiveSummary, CallLog } from "@/lib/api";
import { useAuth } from "@/lib/auth";

// ── Helpers ────────────────────────────────────────────────────────────────

function formatSeconds(s: number): string {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m ${sec}s`;
}

function formatDate(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleDateString("en-IN", {
      day: "2-digit", month: "short", year: "numeric",
    }) + "  " + d.toLocaleTimeString("en-IN", {
      hour: "2-digit", minute: "2-digit", hour12: true,
    });
  } catch {
    return iso;
  }
}

function dateStr(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function monthStr(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function startOfMonth(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

const MONTH_NAMES = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];

// ── Types ──────────────────────────────────────────────────────────────────

type ViewMode = "daily" | "monthly" | "logs";

type PerformanceData = Pick<CallReportResponse, "summary" | "logs">;
const reportCache = new Map<string, PerformanceData>();

// ── Main Page ──────────────────────────────────────────────────────────────

export default function PerformancePage() {
  const { user, isAdmin, loading: authLoading } = useAuth();

  const [mode, setMode] = useState<ViewMode>("daily");
  const [selectedDate, setSelectedDate] = useState(new Date());
  const [selectedMonth, setSelectedMonth] = useState(() => startOfMonth(new Date()));
  const [summary, setSummary] = useState<ExecutiveSummary[]>([]);
  const [logs, setLogs] = useState<CallLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Drawer state
  const [drawerUser, setDrawerUser] = useState<ExecutiveSummary | null>(null);
  const [drawerLogs, setDrawerLogs] = useState<CallLog[]>([]);

  const atLatestPeriod =
    mode === "daily"
      ? dateStr(selectedDate) >= dateStr(new Date())
      : monthStr(selectedMonth) >= monthStr(new Date());

  const fetchData = useCallback(async (force = false) => {
    if (!user) return;

    const params = new URLSearchParams();
    if (mode === "daily") params.set("date", dateStr(selectedDate));
    if (mode === "monthly") params.set("month", monthStr(selectedMonth));
    if (!isAdmin) params.set("user_id", String(user.id));
    const query = params.toString();
    const cacheKey = `${user.id}:${isAdmin}:${mode}:${query}`;
    const cached = !force ? reportCache.get(cacheKey) : undefined;

    if (cached) {
      setSummary(cached.summary);
      setLogs(cached.logs);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError("");
    try {
      const res = await api.get<ApiResponse<CallReportResponse>>(
        `/call-logs?${query}`
      );
      const responseLogs = res.data.logs ?? [];
      const responseSummary = res.data.summary ?? [];
      const scopedLogs = isAdmin
        ? responseLogs
        : responseLogs.filter((log) => log.user_id === user.id || log.user?.id === user.id);
      const scopedSummary = isAdmin
        ? responseSummary
        : responseSummary.filter((item) => item.user_id === user.id);

      reportCache.set(cacheKey, { summary: scopedSummary, logs: scopedLogs });
      setSummary(scopedSummary);
      setLogs(scopedLogs);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to load data");
    } finally {
      setLoading(false);
    }
  }, [isAdmin, mode, selectedDate, selectedMonth, user]);

  useEffect(() => {
    if (!authLoading && user) fetchData();
  }, [authLoading, user, fetchData]);

  function openDrawer(exec: ExecutiveSummary) {
    setDrawerUser(exec);
    setDrawerLogs(report.logsByUser.get(exec.user_id) ?? []);
  }

  const report = useMemo(() => {
    const displayedSummary = [...summary];
    const summarizedUserIds = new Set(summary.map((item) => item.user_id));
    const missingSummaries = new Map<number, ExecutiveSummary>();
    const logsByUser = new Map<number, CallLog[]>();
    let connectedCalls = 0;
    let incomingCalls = 0;

    for (const log of logs) {
      const userId = log.user?.id ?? log.user_id;
      if (userId) {
        const userLogs = logsByUser.get(userId) ?? [];
        userLogs.push(log);
        logsByUser.set(userId, userLogs);
      }
      if (log.is_connected) connectedCalls += 1;
      if (log.direction === "incoming") incomingCalls += 1;

      if (!log.user || summarizedUserIds.has(log.user.id)) continue;
      const item = missingSummaries.get(log.user.id) ?? {
        user_id: log.user.id,
        user_name: log.user.name,
        total_seconds: 0,
        call_count: 0,
        incoming_seconds: 0,
        incoming_count: 0,
        outgoing_seconds: 0,
        outgoing_count: 0,
      };
      if (log.is_connected) {
        item.total_seconds += log.duration_seconds;
        item.call_count += 1;
      }
      missingSummaries.set(log.user.id, item);
    }

    displayedSummary.push(...missingSummaries.values());
    const totalSeconds = displayedSummary.reduce((total, item) => total + item.total_seconds, 0);
    const maxSeconds = Math.max(...displayedSummary.map((item) => item.total_seconds), 1);

    return {
      displayedSummary,
      logsByUser,
      maxSeconds,
      sorted: [...displayedSummary].sort((a, b) => b.total_seconds - a.total_seconds),
      totalCalls: logs.length,
      connectedCalls,
      incomingCalls,
      outgoingCalls: logs.length - incomingCalls,
      totalSeconds,
    };
  }, [logs, summary]);

  return (
    <Layout>
      <div className="p-4 sm:p-6 lg:p-8 bg-background min-h-screen">

        {/* ── Header ── */}
        <div className="mb-6 overflow-hidden rounded-2xl bg-gradient-to-br from-[#005f5c] via-[#006A68] to-[#0b8581] px-5 py-6 text-white shadow-lg shadow-teal-950/15 sm:px-7">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="mb-1 text-xs font-semibold uppercase tracking-[0.2em] text-teal-100">Call Analytics</p>
              <h1 className="text-2xl font-bold tracking-tight">
                {isAdmin ? "Executive Performance" : "My Call Performance"}
              </h1>
              <p className="text-sm text-teal-100 mt-1 font-medium">
                {isAdmin ? "Comprehensive call tracking & team analytics" : "Your personal call performance dashboard"}
              </p>
            </div>
            <button
              onClick={() => fetchData(true)}
              className="flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-xl border border-white/25 bg-white/10 text-white backdrop-blur hover:bg-white/20 transition-all duration-200 w-fit"
            >
              <FaSyncAlt className="w-3.5 h-3.5" /> Refresh
            </button>
          </div>
        </div>

        {/* ── Tab bar ── */}
        <div className="flex gap-1 mb-6 bg-input/50 border border-border/50 rounded-xl p-1 w-full sm:w-fit shadow-sm">
          {(["daily", "monthly", "logs"] as ViewMode[]).map((m) => (
            <button
              key={m}
              onClick={() => setMode(m)}
              className={`flex-1 sm:flex-none px-6 py-2 rounded-lg text-sm font-semibold transition-all duration-200 ${
                mode === m
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "text-foreground/60 hover:text-foreground hover:bg-card"
              }`}
            >
              {m === "daily" ? "Daily" : m === "monthly" ? "Monthly" : "All Logs"}
            </button>
          ))}
        </div>

        {/* ── Date navigator (daily / monthly) ── */}
        {mode !== "logs" && (
          <div className="flex items-center gap-4 mb-6 bg-input/50 border border-border/50 rounded-xl px-5 py-3 w-full sm:w-fit shadow-sm">
            <button
              type="button"
              onClick={() => {
                if (mode === "daily") {
                  const d = new Date(selectedDate);
                  d.setDate(d.getDate() - 1);
                  setSelectedDate(d);
                } else {
                  setSelectedMonth(new Date(
                    selectedMonth.getFullYear(),
                    selectedMonth.getMonth() - 1,
                    1
                  ));
                }
              }}
              aria-label={mode === "daily" ? "Previous day" : "Previous month"}
              title={mode === "daily" ? "Previous day" : "Previous month"}
              className="w-9 h-9 flex items-center justify-center rounded-lg hover:bg-card text-foreground/60 hover:text-primary transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
            >
              <FaChevronLeft className="w-3.5 h-3.5" />
            </button>
            <span className="font-bold text-base text-primary min-w-[150px] text-center">
              {mode === "daily"
                ? selectedDate.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })
                : `${MONTH_NAMES[selectedMonth.getMonth()]} ${selectedMonth.getFullYear()}`}
            </span>
            <button
              type="button"
              onClick={() => {
                if (mode === "daily") {
                  const d = new Date(selectedDate);
                  d.setDate(d.getDate() + 1);
                  if (d <= new Date()) setSelectedDate(d);
                } else {
                  const d = new Date(
                    selectedMonth.getFullYear(),
                    selectedMonth.getMonth() + 1,
                    1
                  );
                  if (d <= startOfMonth(new Date())) setSelectedMonth(d);
                }
              }}
              disabled={atLatestPeriod}
              aria-label={mode === "daily" ? "Next day" : "Next month"}
              title={mode === "daily" ? "Next day" : "Next month"}
              className="w-9 h-9 flex items-center justify-center rounded-lg hover:bg-card text-foreground/60 hover:text-primary transition-all duration-200 disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:hover:text-foreground/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
            >
              <FaChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* ── Error ── */}
        {error && (
          <div className="mb-6 bg-red-500/10 border border-red-500/20 text-red-500 rounded-xl px-5 py-4 text-sm font-medium">
            {error}
          </div>
        )}

        {/* ── Loading ── */}
        {loading ? (
          <div className="flex flex-col items-center justify-center py-32 gap-3">
            <div className="w-6 h-6 border-2 border-border border-t-primary rounded-full animate-spin" />
            <p className="text-foreground/50 font-medium">Loading your performance data…</p>
          </div>
        ) : mode === "logs" ? (
          // ── All Logs view ──
          <AllLogsView logs={logs} />
        ) : (
          <>
            {/* ── Summary stat chips ── */}
            {report.displayedSummary.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 mb-6">
                <StatChip
                  label="Total Talk Time"
                  value={formatSeconds(report.totalSeconds)}
                  icon={<FaClock className="w-4 h-4" />}
                  color="text-primary"
                  accent="bg-primary/10 border-primary/20"
                />
                <StatChip
                  label="Total Calls"
                  value={String(report.totalCalls)}
                  icon={<FaPhone className="w-4 h-4" />}
                  color="text-primary"
                  accent="bg-primary/10 border-primary/20"
                />
                <StatChip
                  label="Connected"
                  value={`${report.connectedCalls} / ${report.totalCalls}`}
                  icon={<FaCheck className="w-4 h-4" />}
                  color="text-primary"
                  accent="bg-primary/10 border-primary/20"
                />
                <StatChip
                  label="Incoming Calls"
                  value={String(report.incomingCalls)}
                  icon={<FaArrowDown className="w-4 h-4" />}
                  color="text-primary"
                  accent="bg-primary/10 border-primary/20"
                />
                <StatChip
                  label="Outgoing Calls"
                  value={String(report.outgoingCalls)}
                  icon={<FaArrowUp className="w-4 h-4" />}
                  color="text-primary"
                  accent="bg-primary/10 border-primary/20"
                />
              </div>
            )}

            {/* ── Executive leaderboard ── */}
            {report.sorted.length === 0 ? (
              <EmptyState />
            ) : (
              <div className="space-y-3">
                {report.sorted.map((exec, i) => (
                  <ExecutiveCard
                    key={exec.user_id}
                    exec={exec}
                    rank={i + 1}
                    maxSeconds={report.maxSeconds}
                    logs={report.logsByUser.get(exec.user_id) ?? []}
                    onClick={() => openDrawer(exec)}
                  />
                ))}
              </div>
            )}
          </>
        )}
      </div>

      {/* ── Drawer ── */}
      {drawerUser && (
        <ExecutiveDrawer
          exec={drawerUser}
          logs={drawerLogs}
          onClose={() => setDrawerUser(null)}
        />
      )}
    </Layout>
  );
}

// ── Stat chip ──────────────────────────────────────────────────────────────

function StatChip({ label, value, icon, color, accent }: {
  label: string;
  value: string;
  icon: React.ReactNode;
  color: string;
  accent: string;
}) {
  return (
    <div className="bg-card border border-border/50 rounded-2xl p-5 flex flex-col gap-3 shadow-sm hover:shadow-md hover:border-primary/50 transition-all duration-300 group">
      <div className="flex items-center justify-between">
        <p className="text-xs font-bold uppercase tracking-wider text-foreground/70 group-hover:text-primary transition-colors">{label}</p>
        <div className={`w-8 h-8 rounded-lg border flex items-center justify-center ${accent} ${color}`}>
          {icon}
        </div>
      </div>
      <p className={`text-2xl font-bold ${color}`}>{value}</p>
    </div>
  );
}

// ── Executive card ─────────────────────────────────────────────────────────

function ExecutiveCard({
  exec, rank, maxSeconds, logs, onClick,
}: {
  exec: ExecutiveSummary;
  rank: number;
  maxSeconds: number;
  logs: CallLog[];
  onClick: () => void;
}) {
  const pct = maxSeconds > 0 ? (exec.total_seconds / maxSeconds) * 100 : 0;
  const connected = logs.filter((l) => l.is_connected).length;
  const notConnected = logs.length - connected;

  const rankBadge = rank === 1
    ? "bg-primary/20 text-primary border-primary/30"
    : rank === 2
    ? "bg-primary/10 text-primary/80 border-primary/20"
    : rank === 3
    ? "bg-primary/5 text-primary/60 border-primary/10"
    : "bg-transparent text-foreground/40 border-border/50";

  const barColor = rank === 1
    ? "bg-primary"
    : rank === 2
    ? "bg-primary/80"
    : rank === 3
    ? "bg-primary/60"
    : "bg-primary/40";

  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full text-left bg-card border border-border/50 rounded-2xl p-5 hover:border-primary/40 hover:shadow-lg hover:shadow-primary/5 transition-all duration-300 group"
    >
      <div className="flex flex-wrap sm:flex-nowrap items-center gap-4">
        {/* Rank badge */}
        <div className={`w-10 h-10 rounded-full border-2 flex items-center justify-center font-bold text-xs flex-shrink-0 ${rankBadge}`}>
          {rank === 1 ? <FaTrophy className="w-4 h-4" /> : `#${rank}`}
        </div>

        {/* Avatar */}
        <div className="w-10 h-10 rounded-full bg-primary flex items-center justify-center text-primary-foreground font-bold text-sm flex-shrink-0">
          {exec.user_name[0]?.toUpperCase()}
        </div>

        {/* Name + call count */}
        <div className="flex-1 min-w-0">
          <p className="font-bold text-foreground group-hover:text-primary transition-colors truncate">{exec.user_name}</p>
          <p className="text-xs text-foreground/70 font-medium mt-0.5">{exec.call_count} connected call{exec.call_count !== 1 ? "s" : ""}</p>
        </div>

        {/* Talk time */}
        <div className="text-right flex-shrink-0 ml-14 sm:ml-0">
          <p className="font-bold text-primary text-lg">{formatSeconds(exec.total_seconds)}</p>
          <p className="text-xs text-foreground/70 font-medium">talk time</p>
        </div>
      </div>

      {/* Progress bar */}
      <div className="mt-4 h-2 bg-input rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-500 ${barColor}`}
          style={{ width: `${pct}%` }}
        />
      </div>

      {/* Connected / Not connected pills */}
      <div className="flex flex-wrap gap-2 mt-4 items-center">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary bg-primary/10 border border-primary/20 px-3 py-1 rounded-full">
          <span className="w-1.5 h-1.5 rounded-full bg-primary inline-block" />
          {connected} connected
        </span>
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground/60 bg-input/50 border border-border/50 px-3 py-1 rounded-full">
          <span className="w-1.5 h-1.5 rounded-full bg-foreground/40 inline-block" />
          {notConnected} not connected
        </span>
        <span className="sm:ml-auto inline-flex items-center gap-1 text-xs text-foreground/70 font-medium group-hover:text-primary transition-colors">
          Click for details <FaChevronRight className="w-2.5 h-2.5" />
        </span>
      </div>
    </button>
  );
}

// ── All Logs view ──────────────────────────────────────────────────────────

function AllLogsView({ logs }: { logs: CallLog[] }) {
  const rowsPerPage = 50;
  const [page, setPage] = useState(1);
  const pageCount = Math.max(1, Math.ceil(logs.length / rowsPerPage));
  const currentPage = Math.min(page, pageCount);
  const visibleLogs = logs.slice((currentPage - 1) * rowsPerPage, currentPage * rowsPerPage);

  if (logs.length === 0) return <EmptyState />;

  return (
    <div className="bg-card border border-border rounded-2xl overflow-x-auto shadow-sm">
      <table className="w-full min-w-[760px] text-sm">
        <thead className="border-b border-border bg-input">
          <tr>
            <th className="text-left px-6 py-4 text-xs font-bold text-foreground/40 uppercase tracking-wider">Executive</th>
            <th className="text-left px-6 py-4 text-xs font-bold text-foreground/40 uppercase tracking-wider">Lead</th>
            <th className="text-left px-6 py-4 text-xs font-bold text-foreground/40 uppercase tracking-wider">Date & Time</th>
            <th className="text-left px-6 py-4 text-xs font-bold text-foreground/40 uppercase tracking-wider">Direction</th>
            <th className="text-left px-6 py-4 text-xs font-bold text-foreground/40 uppercase tracking-wider">Duration</th>
            <th className="text-left px-6 py-4 text-xs font-bold text-foreground/40 uppercase tracking-wider">Status</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {visibleLogs.map((log) => (
            <tr key={log.id} className="hover:bg-input/50 transition-colors duration-150">
              <td className="px-6 py-3">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-full bg-primary flex items-center justify-center text-primary-foreground text-xs font-bold">
                    {log.user?.name?.[0]?.toUpperCase() ?? "?"}
                  </div>
                  <span className="font-medium text-foreground">{log.user?.name ?? "—"}</span>
                </div>
              </td>
              <td className="px-6 py-3 text-foreground/60">{log.lead?.name ?? "—"}</td>
              <td className="px-6 py-3 text-foreground/40 text-xs">{formatDate(log.called_at)}</td>
              <td className="px-6 py-3">
                <span className={`inline-flex text-xs font-semibold px-2.5 py-1 rounded-full border ${
                  log.direction === "incoming"
                    ? "bg-primary/20 text-primary border-primary/30"
                    : "bg-foreground/10 text-foreground/70 border-border"
                }`}>
                  {log.direction === "incoming" ? "Incoming" : "Outgoing"}
                </span>
              </td>
              <td className="px-6 py-3 text-foreground font-medium">
                {log.is_connected ? formatSeconds(log.duration_seconds) : "—"}
              </td>
              <td className="px-6 py-3">
                {log.is_connected ? (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full bg-primary/10 text-primary border border-primary/20">
                    <FaCheck className="w-2.5 h-2.5" /> Connected
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full bg-input/50 text-foreground/50 border border-border/50">
                    <FaTimes className="w-2.5 h-2.5" /> Not Connected
                  </span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {pageCount > 1 && (
        <div className="flex items-center justify-between gap-3 border-t border-border px-6 py-4 text-sm">
          <span className="text-foreground/50 font-medium">
            Showing {(currentPage - 1) * rowsPerPage + 1}–{Math.min(currentPage * rowsPerPage, logs.length)} of {logs.length}
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setPage((v) => Math.max(1, v - 1))}
              disabled={currentPage === 1}
              className="rounded-lg border border-border bg-input px-4 py-2 text-xs font-semibold text-foreground/70 hover:border-primary hover:text-primary transition-all disabled:cursor-not-allowed disabled:opacity-40"
            >
              Previous
            </button>
            <button
              type="button"
              onClick={() => setPage((v) => Math.min(pageCount, v + 1))}
              disabled={currentPage === pageCount}
              className="rounded-lg border border-border bg-input px-4 py-2 text-xs font-semibold text-foreground/70 hover:border-primary hover:text-primary transition-all disabled:cursor-not-allowed disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Executive detail drawer ────────────────────────────────────────────────

function ExecutiveDrawer({
  exec, logs, onClose,
}: {
  exec: ExecutiveSummary;
  logs: CallLog[];
  onClose: () => void;
}) {
  const connected = logs.filter((l) => l.is_connected);
  const connectionRate = logs.length > 0
    ? Math.round((connected.length / logs.length) * 100)
    : 0;
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const previouslyFocusedRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    previouslyFocusedRef.current = document.activeElement as HTMLElement | null;
    closeButtonRef.current?.focus();

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      previouslyFocusedRef.current?.focus();
    };
  }, [onClose]);

  return (
    <>
      {/* Backdrop */}
      <div className="fixed inset-0 bg-black/50 z-40" onClick={onClose} />

      {/* Drawer panel */}
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="executive-drawer-title"
        className="fixed right-0 top-0 h-full w-full sm:max-w-md bg-card border-l border-border shadow-2xl z-50 flex flex-col"
      >

        {/* Drawer header */}
        <div className="flex items-center gap-4 px-6 py-5 bg-gradient-to-r from-[#005f5c] to-[#0b8581]">
          <div className="w-12 h-12 rounded-full bg-white/20 flex items-center justify-center text-white font-bold text-lg border border-white/25">
            {exec.user_name[0]?.toUpperCase()}
          </div>
          <div className="flex-1">
            <p id="executive-drawer-title" className="font-bold text-white text-base">{exec.user_name}</p>
            <p className="text-teal-100 text-xs font-medium">Performance Details</p>
          </div>
          <button
            type="button"
            ref={closeButtonRef}
            onClick={onClose}
            aria-label="Close panel"
            title="Close"
            className="w-8 h-8 flex items-center justify-center rounded-full bg-white/15 hover:bg-white/25 text-white transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
          >
            <FaTimes className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Stats row */}
        <div className="grid grid-cols-3 gap-3 p-4 border-b border-border">
          <div className="bg-input border border-border rounded-xl p-3 text-center">
            <p className="text-base font-bold text-primary">{formatSeconds(exec.total_seconds)}</p>
            <p className="text-xs text-foreground/70 font-semibold mt-1">Talk Time</p>
          </div>
          <div className="bg-input border border-border rounded-xl p-3 text-center">
            <p className="text-base font-bold text-primary">{connected.length}</p>
            <p className="text-xs text-foreground/70 font-semibold mt-1">Connected</p>
          </div>
          <div className="bg-input border border-border rounded-xl p-3 text-center">
            <p className="text-base font-bold text-primary">{connectionRate}%</p>
            <p className="text-xs text-foreground/70 font-semibold mt-1">Rate</p>
          </div>
        </div>

        {/* Connection rate bar */}
        <div className="px-5 py-4 border-b border-border">
          <div className="flex justify-between text-xs text-foreground/50 font-semibold mb-2.5">
            <span>Connection Rate</span>
            <span className="text-primary">{connected.length} of {logs.length} calls</span>
          </div>
          <div className="h-2 bg-input rounded-full overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-primary/50 to-primary rounded-full transition-all duration-500"
              style={{ width: `${connectionRate}%` }}
            />
          </div>
        </div>

        {/* Call log list */}
        <div className="flex-1 overflow-y-auto">
          {logs.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full text-foreground/30">
              <div className="text-5xl mb-3 opacity-30">📞</div>
              <p className="font-medium">No calls in this period</p>
            </div>
          ) : (
            <div className="divide-y divide-border">
              {logs.map((log) => (
                <div key={log.id} className="flex items-center gap-3 px-5 py-4 hover:bg-input/50 transition-colors duration-150">
                  <div className={`w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 border ${
                    log.is_connected
                      ? "bg-primary/10 text-primary border-primary/20"
                      : "bg-foreground/10 text-foreground/50 border-border/50"
                  }`}>
                    {log.is_connected ? (
                      <FaPhoneAlt className="w-3.5 h-3.5" />
                    ) : (
                      <FaPhoneSlash className="w-3.5 h-3.5" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-foreground truncate">
                      {log.lead?.name ?? "Unknown Lead"}
                    </p>
                    <p className="text-xs text-foreground/70">{formatDate(log.called_at)}</p>
                    <p className="text-xs text-foreground/70 capitalize font-medium">{log.direction ?? "outgoing"}</p>
                  </div>
                  <div className="text-right flex-shrink-0">
                    {log.is_connected ? (
                      <span className="text-sm font-bold text-primary">
                        {formatSeconds(log.duration_seconds)}
                      </span>
                    ) : (
                      <span className="text-xs font-semibold text-foreground/50 bg-input/50 border border-border/50 px-2.5 py-1 rounded-lg">
                        Not Connected
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </>
  );
}

// ── Empty state ────────────────────────────────────────────────────────────

function EmptyState() {
  return (
    <div className="flex flex-col items-center justify-center py-32 text-foreground/30">
      <div className="text-6xl mb-4 opacity-20">📊</div>
      <p className="font-bold text-foreground/50 text-lg">No calls recorded for this period</p>
      <p className="text-sm text-foreground/30 mt-2">Try selecting a different date or month</p>
    </div>
  );
}
