"use client";
import { Suspense, useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { FaArrowLeft, FaArrowRight, FaFileExcel, FaFire, FaMapMarkerAlt, FaPhoneAlt } from "react-icons/fa";
import Layout from "@/components/Layout";
import ConfirmDialog from "@/components/ConfirmDialog";
import { api, Lead, PaginatedLeads, ApiResponse, User } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { API_BASE_URL } from "@/lib/constants";
import { useDebouncedValue } from "@/lib/hooks/useDebouncedValue";
import { useLeadHandoff } from "@/lib/leadHandoff";

// Premium status color config: dot color + badge bg + text for light/dark
const STATUS_CONFIG: Record<string, { dot: string; badge: string; label: string }> = {
  new:           { dot: "bg-blue-500",    badge: "bg-blue-500/10 text-blue-600 border border-blue-500/20 dark:bg-blue-500/15 dark:text-blue-400 dark:border-blue-500/25",    label: "New" },
  interested:    { dot: "bg-teal-500",    badge: "bg-teal-500/10 text-teal-700 border border-teal-500/20 dark:bg-teal-500/15 dark:text-teal-400 dark:border-teal-500/25",    label: "Interested" },
  followup:      { dot: "bg-violet-500",  badge: "bg-violet-500/10 text-violet-700 border border-violet-500/20 dark:bg-violet-500/15 dark:text-violet-400 dark:border-violet-500/25", label: "Follow-up" },
  demo:          { dot: "bg-amber-500",   badge: "bg-amber-500/10 text-amber-700 border border-amber-500/20 dark:bg-amber-500/15 dark:text-amber-400 dark:border-amber-500/25",      label: "Demo" },
  converted:     { dot: "bg-emerald-500", badge: "bg-emerald-500/10 text-emerald-700 border border-emerald-500/20 dark:bg-emerald-500/15 dark:text-emerald-400 dark:border-emerald-500/20", label: "Converted" },
  closed:        { dot: "bg-gray-400",    badge: "bg-gray-400/10 text-gray-500 border border-gray-400/20 dark:bg-gray-400/10 dark:text-gray-400 dark:border-gray-400/20",   label: "Closed" },
  not_interested:{ dot: "bg-red-500",     badge: "bg-red-500/10 text-red-600 border border-red-500/20 dark:bg-red-500/15 dark:text-red-400 dark:border-red-500/25",          label: "Not Interested" },
};

const STATUSES = ["", "new", "interested", "followup", "demo", "converted", "closed", "not_interested"];

const STATUS_LABELS: Record<string, string> = {
  "": "All Statuses",
  new: "New",
  interested: "Interested",
  followup: "Follow-up",
  demo: "Demo",
  converted: "Converted",
  closed: "Closed",
  not_interested: "Not Interested",
};

function leadAddress(lead: Lead): string {
  return [lead.address, lead.city, lead.state, lead.pin_code, lead.country]
    .map((part) => (typeof part === "string" ? part.trim() : ""))
    .filter((part, index, parts) => part && parts.indexOf(part) === index)
    .join(", ");
}

function responseCallCount(lead: Lead): number | undefined {
  return lead.call_logs_count ?? lead.calls_count ?? lead.call_count;
}

// Premium priority badge classes
function priorityBadgeClass(priority: string | null | undefined): string {
  if (priority === "hot")  return "bg-red-500/10 text-red-600 border border-red-500/25 dark:bg-red-500/15 dark:text-red-400";
  if (priority === "warm") return "bg-orange-500/10 text-orange-600 border border-orange-500/25 dark:bg-orange-500/15 dark:text-orange-400";
  return "bg-slate-100 text-slate-500 border border-slate-200 dark:bg-slate-500/10 dark:text-slate-400 dark:border-slate-500/20";
}



export default function LeadsPage() {
  return (
    <Suspense fallback={null}>
      <LeadsPageContent />
    </Suspense>
  );
}

function LeadsPageContent() {
  const { isAdmin } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestedStatus = searchParams.get("status") ?? "";
  const requestedFollowups = searchParams.get("followups") ?? "";
  // Lead handoff: "Handed Off" tab for sales users (feature on only).
  const handoff = useLeadHandoff();
  const handedOffView = handoff.enabled === true && !isAdmin && searchParams.get("view") === "handed_off";
  const [leads, setLeads] = useState<Lead[]>([]);
  const [pagination, setPagination] = useState({ page: 1, last: 1, total: 0 });
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [showTodayFollowups, setShowTodayFollowups] = useState(false);
  const [filterReady, setFilterReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [userLeadCounts, setUserLeadCounts] = useState<Record<number, number>>({});
  const [assignedTo, setAssignedTo] = useState<string>("");
  const [callCounts, setCallCounts] = useState<Record<number, number>>({});
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");
  const debouncedSearch = useDebouncedValue(search, 350);
  const hasActiveFilters = Boolean(search || status || assignedTo || showTodayFollowups);

  useEffect(() => {
    const savedFilter = sessionStorage.getItem("dashboard_lead_filter");
    sessionStorage.removeItem("dashboard_lead_filter");

    const urlStatus = STATUSES.includes(requestedStatus) ? requestedStatus : "";
    const urlToday = requestedFollowups === "today";

    setStatus(
      urlStatus || (savedFilter && STATUSES.includes(savedFilter) ? savedFilter : "")
    );
    setShowTodayFollowups(urlToday || savedFilter === "today");
    setFilterReady(true);
  }, [requestedFollowups, requestedStatus]);

  const fetchLeads = useCallback(
    async (page = 1) => {
      if (!filterReady) return;

      setLoading(true);
      try {
        const params = new URLSearchParams({ page: String(page), per_page: "15" });
        if (debouncedSearch) params.append("search", debouncedSearch);
        if (status) params.append("status", status);
        if (assignedTo) params.append("assigned_to", assignedTo);
        if (showTodayFollowups) params.append("followups_today", "1");
        if (handedOffView) params.append("view", "handed_off");
        const res = await api.get<ApiResponse<PaginatedLeads>>(`/leads?${params}`);
        setLeads(res.data.data);
        // WEB-F04: GET /leads already returns meta.user_counts (admin-only,
        // tenant-scoped) - no need for a separate per-user round trip.
        if (res.meta?.user_counts) {
          setUserLeadCounts(res.meta.user_counts as unknown as Record<number, number>);
        }
        const includedCounts = Object.fromEntries(
          res.data.data
            .map((lead) => [lead.id, responseCallCount(lead)] as const)
            .filter((entry): entry is readonly [number, number] => entry[1] !== undefined)
        );
        setCallCounts(includedCounts);

        if (Object.keys(includedCounts).length < res.data.data.length) {
          try {
            const callRes = await api.get<ApiResponse<{ logs?: { lead_id: number }[] }>>("/call-logs");
            const visibleLeadIds = new Set(res.data.data.map((lead) => lead.id));
            const aggregate: Record<number, number> = { ...includedCounts };
            for (const log of callRes.data.logs ?? []) {
              if (!visibleLeadIds.has(log.lead_id)) continue;
              aggregate[log.lead_id] = (aggregate[log.lead_id] ?? 0) + 1;
            }
            setCallCounts(aggregate);
          } catch {
            // Keep the lead list available if call reporting is unavailable.
          }
        }
        setPagination({ page: res.data.current_page, last: res.data.last_page, total: res.data.total });
      } finally {
        setLoading(false);
      }
   }, [debouncedSearch, status, assignedTo, showTodayFollowups, filterReady, handedOffView]
  );

  useEffect(() => {
    if (isAdmin) {
      // Per-user lead counts come from GET /leads's meta.user_counts
      // instead (see fetchLeads) - this call is only for the user list
      // itself (assign-filter dropdown), not one request per user.
      api.get<ApiResponse<User[]>>("/users").then((r) => setUsers(r.data));
    }
  },
   [isAdmin]);


  useEffect(() => {
    fetchLeads(1);
  }, [fetchLeads]);

  async function handleDelete() {
    if (confirmDeleteId == null) return;
    const id = confirmDeleteId;
    setDeleteId(id);
    try {
      await api.delete(`/leads/${id}`);
      setLeads((prev) => prev.filter((l) => l.id !== id));
    } finally {
      setDeleteId(null);
      setConfirmDeleteId(null);
    }
  }

  async function handleExportExcel() {
    setExporting(true);
    setExportError("");
    try {
      const params = new URLSearchParams();
      if (search) params.append("search", search);
      if (status) params.append("status", status);
      if (assignedTo) params.append("assigned_to", assignedTo);
      if (showTodayFollowups) params.append("followups_today", "1");
      params.append("export", "excel");

      const token = localStorage.getItem("crm_token");
      const res = await fetch(`${API_BASE_URL}/leads/export?${params}`, {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        },
      });
      if (!res.ok) {
        throw new Error(`Export failed: ${res.status} ${res.statusText}`);
      }
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "leads.xlsx";
      a.click();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : "Could not export leads. Please try again.");
    } finally {
      setExporting(false);
    }
  }

  return (
    <Layout>
      <div className="min-h-full bg-[#f7fbfb] p-4 sm:p-6 lg:p-8">
        <div className="mb-6 overflow-hidden rounded-2xl bg-gradient-to-br from-[#005f5c] via-[#006A68] to-[#0b8581] px-5 py-6 text-white shadow-lg shadow-teal-950/15 sm:px-7">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="mb-1 text-xs font-semibold uppercase tracking-[0.2em] text-teal-100">Customer pipeline</p>
            <h1 className="text-2xl font-bold tracking-tight">
              {handedOffView ? "Handed Off" : showTodayFollowups ? "Today's Follow-ups" : "Leads"}{" "}
              <span className="font-normal text-lg text-teal-100">({pagination.total})</span>
            </h1>
            {showTodayFollowups && (
              <Link href="/leads" className="text-sm text-teal-100 underline-offset-4 hover:underline">
                Clear follow-up filter
              </Link>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {handoff.enabled === true && (
              <>
                <Link
                  href="/leads/handover"
                  className="flex-1 rounded-xl border border-white/25 bg-white/10 px-4 py-2.5 text-center text-sm font-semibold text-white backdrop-blur transition-colors hover:bg-white/20 sm:flex-none"
                >
                  Hand over follow-ups
                </Link>
                <Link
                  href="/leads/handover/return"
                  className="flex-1 rounded-xl border border-white/25 bg-white/10 px-4 py-2.5 text-center text-sm font-semibold text-white backdrop-blur transition-colors hover:bg-white/20 sm:flex-none"
                >
                  Return leave cover
                </Link>
              </>
            )}
            {isAdmin && (
              <button
                onClick={handleExportExcel}
                disabled={exporting}
                className="flex-1 rounded-xl border border-white/25 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white backdrop-blur transition-colors hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-60 sm:flex-none"
              >
                {exporting ? (
                  "Exporting…"
                ) : (
                  <span className="inline-flex items-center gap-2">
                    <FaFileExcel className="h-3.5 w-3.5" /> Export Excel
                  </span>
                )}
              </button>
            )}
            <Link
              href="/leads/new"
              className="flex-1 rounded-xl bg-white px-4 py-2.5 text-center text-sm font-semibold text-[#006A68] shadow-sm transition-colors hover:bg-teal-50 sm:flex-none"
            >
              + Add Lead
            </Link>
          </div>
        </div></div>

        {exportError && (
          <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {exportError}
          </div>
        )}

        {/* Lead handoff tabs (sales users, feature on) */}
        {handoff.enabled === true && !isAdmin && (
          <div role="tablist" aria-label="Lead views" className="mb-4 inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-sm">
            <Link
              href="/leads"
              role="tab"
              aria-selected={!handedOffView}
              className={`rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${!handedOffView ? "bg-[#006A68] text-white" : "text-gray-600 hover:bg-slate-50"}`}
            >
              My Leads
            </Link>
            <Link
              href="/leads?view=handed_off"
              role="tab"
              aria-selected={handedOffView}
              className={`rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${handedOffView ? "bg-[#006A68] text-white" : "text-gray-600 hover:bg-slate-50"}`}
            >
              Handed Off
            </Link>
          </div>
        )}

        {/* Filters */}
        <div className="mb-6 flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="relative w-full sm:min-w-[200px] sm:max-w-xs sm:flex-1">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, email, company…"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 pr-9 text-sm transition focus:border-[#12BDB8] focus:bg-white focus:outline-none focus:ring-4 focus:ring-teal-50"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
              >
                ✕
              </button>
            )}
          </div>
          <select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setShowTodayFollowups(false);
            }}
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#12BDB8] sm:w-auto"
          >
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABELS[s]}
              </option>
            ))}
          </select>

          {/* User filter — admin only */}
          {isAdmin && users.length > 0 && (
            <select
              value={assignedTo}
              onChange={(e) => setAssignedTo(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#12BDB8] sm:w-auto"
            >
              <option value="">All Users</option>
              {users.map((u) => (
                <option key={u.id} value={String(u.id)}>
                  {u.name}
                  {userLeadCounts[u.id] !== undefined
                    ? ` (${userLeadCounts[u.id]})`
                    : ""}
                </option>
              ))}
            </select>
          )}

          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setSearch("");
                setStatus("");
                setAssignedTo("");
                setShowTodayFollowups(false);
              }}
              className="text-sm font-semibold text-gray-500 hover:text-gray-700 underline-offset-2 hover:underline"
            >
              Clear filters
            </button>
          )}
        </div>

        {/* Table */}
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          {loading ? (
            <div className="flex items-center justify-center py-16 gap-2 text-gray-500">
              <div className="w-5 h-5 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
              Loading…
            </div>
          ) : leads.length === 0 ? (
            <div className="py-16 text-center text-sm text-gray-400">
              {hasActiveFilters ? (
                <>
                  <p>No leads match your filters.</p>
                  <button
                    type="button"
                    onClick={() => {
                      setSearch("");
                      setStatus("");
                      setAssignedTo("");
                      setShowTodayFollowups(false);
                    }}
                    className="mt-2 font-semibold text-[#006A68] hover:underline"
                  >
                    Clear filters
                  </button>
                </>
              ) : (
                <p>No leads found.</p>
              )}
            </div>
          ) : (
            <>
            <div className="divide-y divide-border/50 md:hidden">
              {leads.map((lead) => {
                const address = leadAddress(lead);
                return (
                  <article
                    key={lead.id}
                    onClick={() => router.push(`/leads/${lead.id}`)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        router.push(`/leads/${lead.id}`);
                      }
                    }}
                    tabIndex={0}
                    role="button"
                    aria-label={`View ${lead.name}`}
                    className="cursor-pointer p-4 transition hover:bg-teal-50/40 focus:outline-none focus-visible:bg-teal-50/40 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#12BDB8]"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-gray-900">{lead.name}</p>
                        <p className="mt-0.5 truncate text-xs text-gray-500">{lead.company || "No company"}</p>
                      </div>
                      <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
                        {lead.priority && (
                          <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold capitalize ${priorityBadgeClass(lead.priority)}`}>
                            <FaFire className="h-2.5 w-2.5" /> {lead.priority}
                          </span>
                        )}
                        <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${STATUS_CONFIG[lead.status]?.badge ?? "bg-gray-400/10 text-gray-500 border border-gray-400/20"}`}>
                          <span className={`inline-block h-1.5 w-1.5 rounded-full ${STATUS_CONFIG[lead.status]?.dot ?? "bg-gray-400"}`} />
                          {STATUS_CONFIG[lead.status]?.label ?? lead.status}
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-full border border-border bg-input px-2.5 py-1 text-xs font-semibold text-foreground/60" title="Total calls">
                          <FaPhoneAlt className="h-2.5 w-2.5" /> {callCounts[lead.id] ?? 0}
                        </span>
                      </div>
                    </div>
                    <div className="mt-3 space-y-2 text-xs text-gray-600">
                      {lead.phone && (
                        <a href={`tel:${lead.phone}`} onClick={(e) => e.stopPropagation()} className="flex w-fit items-center gap-2 font-medium hover:text-blue-600">
                          <FaPhoneAlt className="h-3 w-3 text-blue-500" /> {lead.phone}
                        </a>
                      )}
                      <div className="flex items-start gap-2">
                        <FaMapMarkerAlt className="mt-0.5 h-3 w-3 shrink-0 text-rose-400" />
                        <span className="line-clamp-2 leading-5" title={address || undefined}>{address || "Address not provided"}</span>
                      </div>
                      <p className="text-gray-500">{handedOffView ? "Now with" : "Assigned to"}: {lead.assigned_to?.name ?? "Unassigned"}</p>
                    </div>
                  </article>
                );
              })}
            </div>
            <div className="hidden overflow-x-auto md:block">
            <table className="w-full min-w-[900px] text-sm">
              <thead className="border-b border-slate-200 bg-slate-50/80">
                <tr>
                  <th className="text-left px-6 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Name</th>
                  <th className="text-left px-6 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Company</th>
                  <th className="text-left px-6 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Address</th>
                  <th className="text-left px-6 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Status</th>
                  <th className="text-left px-6 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">{handedOffView ? "Now With" : "Assigned To"}</th>
                  <th className="text-right px-6 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {leads.map((lead) => (
                  <tr
                    key={lead.id}
                    onClick={() => router.push(`/leads/${lead.id}`)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        router.push(`/leads/${lead.id}`);
                      }
                    }}
                    tabIndex={0}
                    className="cursor-pointer transition-colors hover:bg-teal-50/40 focus:outline-none focus-visible:bg-teal-50/40 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#12BDB8]"
                  >
                    <td className="px-6 py-4">
                      <Link
                        href={`/leads/${lead.id}`}
                        onClick={(e) => e.stopPropagation()}
                        className="font-medium text-gray-900 hover:text-blue-600"
                      >
                        {lead.name}
                      </Link>
                      <div className="mt-1 space-y-1">
                        {lead.phone && (
                          <a
                            href={`tel:${lead.phone}`}
                            onClick={(e) => e.stopPropagation()}
                            className="flex w-fit items-center gap-1.5 text-xs font-medium text-gray-600 transition-colors hover:text-blue-600"
                            aria-label={`Call ${lead.name} at ${lead.phone}`}
                          >
                            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-blue-50 text-blue-600">
                              <FaPhoneAlt className="h-2.5 w-2.5" aria-hidden="true" />
                            </span>
                            {lead.phone}
                          </a>
                        )}
                        {lead.email && <p className="text-xs text-gray-400">{lead.email}</p>}
                      </div>
                    </td>
                    <td className="px-6 py-4 text-gray-600">{lead.company ?? "—"}</td>
                    <td className="max-w-[260px] px-6 py-4">
                      <div className="flex items-start gap-2 text-gray-600">
                        <FaMapMarkerAlt className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />
                        <span className="line-clamp-2 text-xs leading-5" title={leadAddress(lead) || undefined}>
                          {leadAddress(lead) || "Address not provided"}
                        </span>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {lead.priority && (
                          <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold capitalize ${priorityBadgeClass(lead.priority)}`}>
                            <FaFire className="h-2.5 w-2.5" /> {lead.priority}
                          </span>
                        )}
                        <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${STATUS_CONFIG[lead.status]?.badge ?? "bg-gray-400/10 text-gray-500 border border-gray-400/20"}`}>
                          <span className={`inline-block h-1.5 w-1.5 rounded-full ${STATUS_CONFIG[lead.status]?.dot ?? "bg-gray-400"}`} />
                          {STATUS_CONFIG[lead.status]?.label ?? lead.status}
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-full border border-border bg-input px-2.5 py-1 text-xs font-semibold text-foreground/60" title="Total calls">
                          <FaPhoneAlt className="h-2.5 w-2.5" /> {callCounts[lead.id] ?? 0}
                        </span>
                      </div>
                    </td>
                    <td className="px-6 py-4 text-gray-600">{lead.assigned_to?.name ?? "Unassigned"}</td>
                    <td className="px-6 py-4 text-right space-x-3">
                      {handedOffView ? (
                        <span className="text-xs font-medium text-gray-400">View only</span>
                      ) : (
                      <Link
                        href={`/leads/${lead.id}/edit`}
                        onClick={(e) => e.stopPropagation()}
                        className="text-blue-600 hover:underline text-xs font-medium"
                      >
                        Edit
                      </Link>
                      )}
                      {isAdmin && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setConfirmDeleteId(lead.id);
                          }}
                          disabled={deleteId === lead.id}
                          className="text-red-500 hover:underline text-xs font-medium disabled:opacity-40"
                        >
                          {deleteId === lead.id ? "…" : "Delete"}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
            </>
          )}
        </div>

        {/* Pagination */}
        {pagination.last > 1 && (
          <div className="flex flex-wrap items-center justify-center gap-2 mt-6">
            <button
              disabled={loading || pagination.page === 1}
              onClick={() => fetchLeads(pagination.page - 1)}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm shadow-sm transition hover:bg-slate-50 disabled:opacity-40"
            >
              <FaArrowLeft className="w-3 h-3" /> Prev
            </button>
            <span className="text-sm text-gray-500">
              Page {pagination.page} of {pagination.last}
            </span>
            <button
              disabled={loading || pagination.page === pagination.last}
              onClick={() => fetchLeads(pagination.page + 1)}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm shadow-sm transition hover:bg-slate-50 disabled:opacity-40"
            >
              Next <FaArrowRight className="w-3 h-3" />
            </button>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={confirmDeleteId !== null}
        title="Delete this lead?"
        message="This will permanently remove the lead and its history. This cannot be undone."
        confirmLabel="Delete"
        destructive
        busy={deleteId !== null}
        onConfirm={handleDelete}
        onCancel={() => setConfirmDeleteId(null)}
      />
    </Layout>
  );
}
