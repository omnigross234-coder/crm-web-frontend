"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { FaArrowRight, FaChartLine, FaPhone, FaCheckCircle, FaCalendar } from "react-icons/fa";
import Layout from "@/components/Layout";
import PlatformDashboard from "@/components/PlatformDashboard";
import { api, DashboardStats, ApiResponse, Lead, PaginatedLeads } from "@/lib/api";
import { useAuth } from "@/lib/auth";

const STATUS_COLORS: Record<string, string> = {
  new: "bg-primary/20 text-primary border border-primary/30",
  interested: "bg-primary/15 text-primary border border-primary/20",
  followup: "bg-primary/10 text-primary/90 border border-primary/20",
  demo: "bg-amber-500/15 text-amber-700 border border-amber-500/25 dark:text-amber-400",
  converted: "bg-primary text-primary-foreground border border-primary shadow-sm shadow-primary/20",
  closed: "bg-input/50 text-foreground/50 border border-border/50",
  not_interested: "bg-foreground/5 text-foreground/60 border border-foreground/10",
};

const STATUS_LABELS: Record<string, string> = {
  new: "New",
  interested: "Interested",
  followup: "Follow-up",
  demo: "Demo",
  converted: "Converted",
  closed: "Closed",
  not_interested: "Not Interested",
};

function StatCard({
  label,
  value,
  href,
  filter,
  icon,
}: {
  label: string;
  value: number;
  href: string;
  filter: string;
  icon?: React.ReactNode;
}) {
  const card = (
    <div className="h-full bg-card border border-border/50 hover:border-primary/50 rounded-2xl p-6 shadow-sm hover:shadow-md transition-all duration-300 group">
      <div className="flex items-center justify-between mb-3">
        <p className="text-xs font-bold text-foreground/70 group-hover:text-primary transition-colors uppercase tracking-wider">{label}</p>
        {icon && (
          <div className="w-9 h-9 rounded-lg border border-primary/20 bg-primary/10 flex items-center justify-center text-primary transition-transform duration-300 group-hover:scale-110 group-hover:rotate-3">
            {icon}
          </div>
        )}
      </div>
      <p className="text-4xl font-bold text-primary group-hover:brightness-110 transition-all">{value}</p>
    </div>
  );

  return (
    <Link
      href={href}
      onClick={() => sessionStorage.setItem("dashboard_lead_filter", filter)}
      className="block hover:-translate-y-1 transition-all duration-300"
    >
      {card}
    </Link>
  );
}

export default function DashboardPage() {
  const { user, isAdmin, isSuperAdmin, loading: authLoading } = useAuth();
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [todayFollowups, setTodayFollowups] = useState<Lead[]>([]);
  const [showTodayFollowups, setShowTodayFollowups] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadDashboard = useCallback(() => {
    if (authLoading || !user || isSuperAdmin) {
      if (!authLoading) setLoading(false);
      return;
    }

    setLoading(true);
    setError("");

    const followupParams = new URLSearchParams({
      followups_today: "1",
      per_page: "50",
    });

    if (!isAdmin && user?.id) {
      followupParams.set("assigned_to", String(user.id));
    }

    Promise.all([
      api.get<ApiResponse<DashboardStats>>("/dashboard/stats"),
      api.get<ApiResponse<PaginatedLeads>>(`/leads?${followupParams}`),
    ])
      .then(([statsRes, followupsRes]) => {
        setStats(statsRes.data);
        setTodayFollowups(followupsRes.data.data);
        // UX-WEB-004: this panel has a "Hide" control but nothing ever
        // revealed it — auto-show it when there's actually something to
        // show, same as it would if a user were choosing to open it.
        if (followupsRes.data.data.length > 0) setShowTodayFollowups(true);
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [authLoading, isAdmin, isSuperAdmin, user]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  // Phase 3 (Platform Command Center): the Super Admin dashboard is a
  // separate, self-contained component — it fetches its own data
  // (GET /dashboard/platform plus the existing audit-log/backup
  // endpoints) rather than sharing this page's tenant-scoped
  // /dashboard/stats data flow, which doesn't apply to a platform-wide view.
  if (isSuperAdmin) {
    return <Layout><PlatformDashboard /></Layout>;
  }

  return (
    <Layout>
      <div className="p-4 sm:p-6 lg:p-8 bg-background min-h-screen">
        <div className="mb-8">
          <h1 className="text-4xl font-bold text-foreground tracking-tight">Dashboard</h1>
          <p className="mt-2 text-foreground/70 font-medium">Your performance at a glance</p>
        </div>

        {loading && (
          <div className="flex flex-col items-center justify-center py-24 gap-3">
            <div className="w-6 h-6 border-3 border-transparent border-t-primary rounded-full animate-spin" />
            <p className="text-foreground/50 font-medium">Loading your dashboard…</p>
          </div>
        )}

        {error && (
          <div className="flex flex-wrap items-center justify-between gap-3 bg-red-500/10 border border-red-500/20 text-red-500 rounded-2xl px-5 py-4 text-sm font-medium mb-8 shadow-sm">
            <span>{error}</span>
            <button type="button" onClick={loadDashboard} className="font-semibold underline underline-offset-2 hover:text-red-600">
              Retry
            </button>
          </div>
        )}

        {stats && (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-5 mb-8">
              <StatCard label="Total Leads" value={stats.total_leads} href="/leads/" filter="all" icon={<FaChartLine className="w-5 h-5" />} />
              <StatCard label="New" value={stats.new_leads} href="/leads/?status=new" filter="new" icon={<FaPhone className="w-5 h-5" />} />
              <StatCard label="Follow-up" value={stats.followup_leads} href="/leads/?status=followup" filter="followup" icon={<FaCalendar className="w-5 h-5" />} />
              <StatCard label="Converted" value={stats.converted} href="/leads/?status=converted" filter="converted" icon={<FaCheckCircle className="w-5 h-5" />} />
              <StatCard
                label="Follow-ups Today"
                value={stats.followups_today}
                href="/leads/?followups=today"
                filter="today"
                icon={<FaCalendar className="w-5 h-5" />}
              />
            </div>

            {showTodayFollowups && (
              <div className="bg-card rounded-2xl border border-border/50 shadow-sm mb-8 overflow-hidden">
                <div className="px-6 py-5 border-b border-border/50 bg-input/30 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-bold text-foreground text-lg">Today&apos;s Follow-ups</h2>
                    <p className="text-xs text-foreground/50 font-medium mt-1">
                      {new Date().toLocaleDateString("en-IN", {
                        day: "2-digit",
                        month: "short",
                        year: "numeric",
                      })}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowTodayFollowups(false)}
                    className="text-sm font-semibold text-foreground/50 hover:text-foreground transition-colors"
                  >
                    Hide
                  </button>
                </div>
                <div className="divide-y divide-border/50">
                  {todayFollowups.length === 0 && (
                    <p className="px-6 py-12 text-center text-foreground/40 text-sm font-medium">
                      No follow-ups scheduled for today
                    </p>
                  )}
                  {todayFollowups.map((lead) => (
                    <Link
                      key={lead.id}
                      href={`/leads/${lead.id}`}
                      className="flex items-center gap-4 px-6 py-4 hover:bg-input/50 transition-colors duration-200 group"
                    >
                      <div className="w-10 h-10 rounded-full border border-primary/20 bg-primary/10 flex items-center justify-center text-primary font-bold text-sm shadow-sm group-hover:scale-110 transition-transform">
                        {(lead.name?.[0] || "L").toUpperCase()}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold text-foreground truncate group-hover:text-primary transition-colors">{lead.name}</p>
                        <p className="text-xs text-foreground/50 truncate font-medium">
                          {lead.company ?? lead.phone ?? lead.email ?? "–"}
                        </p>
                      </div>
                      <span
                        className={`text-xs font-bold px-3 py-1.5 rounded-lg capitalize ${
                          STATUS_COLORS[lead.status] ?? "bg-input text-foreground/60 border border-border/50"
                        }`}
                      >
                        {STATUS_LABELS[lead.status] ?? lead.status}
                      </span>
                    </Link>
                  ))}
                </div>
              </div>
            )}
            

            <div className="bg-card rounded-2xl border border-border/50 shadow-sm overflow-hidden">
              <div className="px-6 py-5 border-b border-border/50 bg-input/30 flex items-center justify-between gap-3">
                <h2 className="font-bold text-foreground text-lg">Recent Leads</h2>
                <Link href="/leads" className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:brightness-110 transition-colors group">
                  View all <FaArrowRight className="w-3 h-3 group-hover:translate-x-1 transition-transform" />
                </Link>
              </div>
              <div className="divide-y divide-border/50">
                {stats.recent_leads.length === 0 && (
                  <p className="px-6 py-12 text-center text-foreground/40 text-sm font-medium">No leads yet</p>
                )}
                {stats.recent_leads.map((lead: Lead) => (
                    <Link
                      key={lead.id}
                      href={`/leads/${lead.id}`}
                      className="flex items-center gap-4 px-4 sm:px-6 py-4 hover:bg-input/50 transition-colors group"
                    >
                      <div className="w-9 h-9 rounded-full border border-primary/20 bg-primary/10 flex items-center justify-center text-primary font-bold text-sm shadow-sm group-hover:scale-110 transition-transform">
                        {(lead.name?.[0] || "L").toUpperCase()}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-foreground truncate group-hover:text-primary transition-colors">{lead.name}</p>
                        <p className="text-xs text-foreground/50 truncate">
                          {lead.company ?? lead.phone ?? lead.email ?? "–"}
                        </p>
                      </div>
                      <span
                        className={`text-xs font-bold px-3 py-1.5 rounded-lg capitalize ${
                          STATUS_COLORS[lead.status] ?? "bg-input text-foreground/60 border border-border/50"
                        }`}
                      >
                        {STATUS_LABELS[lead.status] ?? lead.status}
                      </span>
                    </Link>
                  ))}
              </div>
            </div>
          </>
        )}
      </div>
    </Layout>
  );
}
