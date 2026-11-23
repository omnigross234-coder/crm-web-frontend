"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api, ApiResponse } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import BrandLogo from "@/components/BrandLogo";
import AppFooter from "@/components/AppFooter";
import { 
  FaCheckCircle, 
  FaChartLine, 
  FaUsers, 
  FaPhoneAlt, 
  FaChevronRight, 
  FaArrowRight,
  FaArrowUp,
  FaSearch,
  FaClock
} from "react-icons/fa";

interface Plan {
  id: number;
  name: string;
  slug: string;
  price: string;
  billing_cycle: string;
  seat_limit: number | null;
  features: Record<string, boolean>;
}

const FEATURE_LABELS: Record<string, string> = {
  leads: "Lead management",
  followups: "Follow-up tracking",
  call_logs: "Call log tracking",
  priority_support: "Priority support",
};

const TABS = [
  { id: "pipeline", name: "Pipeline" },
  { id: "calls", name: "Call Logs" },
  { id: "reports", name: "Analytics" }
] as const;

function featureLabel(key: string) {
  return (
    FEATURE_LABELS[key] ??
    key.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())
  );
}

export default function HomePage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const [plans, setPlans] = useState<Plan[]>([]);
  const [plansLoading, setPlansLoading] = useState(true);
  const [plansError, setPlansError] = useState("");
  const [activeTab, setActiveTab] = useState<"pipeline" | "calls" | "reports">("pipeline");

  useEffect(() => {
    if (!authLoading && user) router.replace("/dashboard");
  }, [authLoading, user, router]);

  useEffect(() => {
    let cancelled = false;
    async function fetchPlans() {
      setPlansLoading(true);
      setPlansError("");
      try {
        const res = await api.get<ApiResponse<Plan[]>>("/billing/plans");
        if (!cancelled) setPlans(res.data);
      } catch (err) {
        if (!cancelled) {
          setPlansError(
            err instanceof Error ? err.message : "Could not load pricing right now."
          );
        }
      } finally {
        if (!cancelled) setPlansLoading(false);
      }
    }
    void fetchPlans();
    return () => {
      cancelled = true;
    };
  }, []);

  if (authLoading || user) return null;

  return (
    <div className="min-h-screen bg-[#091718] text-slate-100 font-sans selection:bg-[#4BC3C4]/30 selection:text-white relative overflow-x-hidden">
      
      {/* Premium Tech Grid Background Overlay */}
      <div className="absolute inset-0 bg-[linear-gradient(to_right,rgba(255,255,255,0.012)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.012)_1px,transparent_1px)] bg-[size:3.5rem_3.5rem] [mask-image:radial-gradient(ellipse_60%_50%_at_50%_0%,#000_80%,transparent_100%)] pointer-events-none z-0" />

      {/* Background Radial Glow Lights */}
      <div className="absolute top-[-15%] left-[-15%] w-[70%] h-[70%] rounded-full bg-[#4BC3C4]/8 blur-[160px] pointer-events-none" />
      <div className="absolute top-[25%] right-[-15%] w-[60%] h-[60%] rounded-full bg-blue-500/5 blur-[150px] pointer-events-none" />
      <div className="absolute bottom-[20%] left-[-10%] w-[60%] h-[60%] rounded-full bg-[#005f60]/8 blur-[160px] pointer-events-none" />
      <div className="absolute bottom-[-10%] right-[10%] w-[50%] h-[50%] rounded-full bg-[#4BC3C4]/5 blur-[140px] pointer-events-none" />

      {/* Navigation Header */}
      <header className="sticky top-0 z-50 w-full border-b border-white/5 bg-[#091718]/75 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between">
          <Link href="/" className="group transition-transform hover:scale-[1.01]">
            <BrandLogo lightText={true} />
          </Link>
          
          <nav className="hidden md:flex items-center gap-8 text-sm font-medium text-slate-400">
            <a href="#features" className="hover:text-white transition-colors">Features</a>
            <a href="#demo" className="hover:text-white transition-colors">Interactive Demo</a>
            <a href="#pricing" className="hover:text-white transition-colors">Pricing</a>
          </nav>

          <div className="flex items-center gap-6">
            <Link 
              href="/login" 
              className="text-sm font-medium text-slate-400 hover:text-white transition-colors"
            >
              Sign in
            </Link>
            <Link
              href="/signup"
              className="inline-flex items-center justify-center rounded-lg bg-[#4BC3C4] hover:bg-[#3da8a9] px-4 py-2 text-sm font-bold text-[#091718] shadow-lg shadow-[#4BC3C4]/15 hover:shadow-[#4BC3C4]/30 transition-all duration-200 hover:-translate-y-0.5"
            >
              Start free trial
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative max-w-7xl mx-auto px-6 pt-24 pb-16 text-center z-10">
        
        {/* Floating Announcement Badge */}
        <div className="inline-flex items-center gap-2 rounded-full border border-[#4BC3C4]/30 bg-[#4BC3C4]/5 px-4 py-1.5 text-xs font-semibold text-[#4BC3C4] mb-8 hover:border-[#4BC3C4]/50 hover:bg-[#4BC3C4]/15 transition-all duration-300">
          <span className="relative flex h-2 w-2">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#4BC3C4] opacity-75"></span>
            <span className="relative inline-flex rounded-full h-2 w-2 bg-[#4BC3C4]"></span>
          </span>
          Introducing OGClient 2.0
        </div>

        {/* Heading */}
        <h1 className="text-4xl sm:text-7xl font-extrabold tracking-tight text-white leading-[1.1] max-w-5xl mx-auto">
          Close more leads with a CRM built for{" "}
          <span className="bg-gradient-to-r from-[#4BC3C4] via-teal-300 to-blue-400 bg-clip-text text-transparent drop-shadow-[0_2px_15px_rgba(0,191,182,0.2)]">
            high-performance sales
          </span>
        </h1>

        {/* Subtitle */}
        <p className="mt-6 text-lg sm:text-xl text-slate-400 max-w-3xl mx-auto leading-relaxed">
          Track every lead, automate follow-ups, and see your whole team&apos;s
          conversion rates in one beautiful, lightning-fast dashboard.
        </p>

        {/* CTA Buttons */}
        <div className="mt-12 flex flex-col sm:flex-row items-center justify-center gap-4 max-w-md mx-auto sm:max-w-none">
          <Link
            href="/signup"
            className="w-full sm:w-auto inline-flex items-center justify-center rounded-xl bg-gradient-to-r from-[#4BC3C4] to-[#008d87] hover:from-[#3da8a9] hover:to-[#007b75] px-8 py-4 text-base font-extrabold text-[#091718] shadow-xl shadow-[#4BC3C4]/15 hover:shadow-[#4BC3C4]/25 transition-all duration-200 hover:-translate-y-0.5"
          >
            Start your free trial <FaChevronRight className="w-3.5 h-3.5 ml-2.5" />
          </Link>
          <Link
            href="/login"
            className="w-full sm:w-auto inline-flex items-center justify-center rounded-xl border border-white/10 bg-white/5 hover:bg-white/10 px-8 py-4 text-base font-bold text-slate-300 hover:text-white transition-all duration-200 backdrop-blur-sm"
          >
            Schedule Demo
          </Link>
        </div>

        {/* Product Visual Showcase - Simulated Dashboard UI */}
        <div className="mt-20 sm:mt-28 max-w-5xl mx-auto rounded-2xl border border-white/10 bg-[#0c1317]/80 shadow-[0_20px_50px_rgba(0,0,0,0.5)] backdrop-blur-md p-4 sm:p-6 overflow-hidden relative group">
          <div className="absolute inset-0 bg-gradient-to-tr from-[#4BC3C4]/5 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-700 pointer-events-none" />
          
          {/* Dashboard Window Header */}
          <div className="flex items-center justify-between pb-4 border-b border-white/5 mb-6">
            <div className="flex items-center gap-2">
              <span className="w-3.5 h-3.5 rounded-full bg-red-500/80" />
              <span className="w-3.5 h-3.5 rounded-full bg-yellow-500/80" />
              <span className="w-3.5 h-3.5 rounded-full bg-green-500/80" />
            </div>
            <div className="rounded-lg bg-white/5 px-4 py-1 text-xs text-slate-400 border border-white/5 font-mono select-none flex items-center gap-2">
              <FaSearch className="w-2.5 h-2.5 opacity-55" /> search clients...
            </div>
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-[#4BC3C4] animate-pulse" />
              <span className="text-[10px] font-semibold text-slate-500 uppercase">Live Pipeline</span>
            </div>
          </div>

          {/* Dashboard Mock Grid */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 text-left">
            
            {/* Lead Funnel Widget */}
            <div className="rounded-xl bg-[#060b0d]/75 border border-white/5 p-5 flex flex-col justify-between">
              <div>
                <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Active Leads</span>
                <h4 className="text-3xl font-extrabold text-white mt-1">1,482</h4>
                <div className="mt-2 inline-flex items-center gap-1 text-[10px] text-emerald-400 font-bold bg-emerald-500/10 px-2 py-0.5 rounded-md">
                  <FaArrowUp className="w-2 h-2" /> +12.4% this month
                </div>
              </div>
              <div className="mt-6 space-y-4">
                {[
                  { name: "New Enquiries", val: "78%", col: "bg-[#4BC3C4]" },
                  { name: "Calls Scheduled", val: "54%", col: "bg-blue-500" },
                  { name: "Contracts Sent", val: "28%", col: "bg-teal-400" }
                ].map((item) => (
                  <div key={item.name} className="space-y-1">
                    <div className="flex justify-between text-xs font-semibold text-slate-400">
                      <span>{item.name}</span>
                      <span>{item.val}</span>
                    </div>
                    <div className="h-1.5 w-full bg-white/5 rounded-full overflow-hidden">
                      <div className={`h-full ${item.col} rounded-full`} style={{ width: item.val }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Glowing Analytical Graph Widget */}
            <div className="rounded-xl bg-[#060b0d]/75 border border-white/5 p-5 md:col-span-2 flex flex-col justify-between relative overflow-hidden">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Sales Revenue Graph</span>
                  <h4 className="text-3xl font-extrabold text-white mt-1">₹12,48,000</h4>
                </div>
                <div className="text-right">
                  <span className="text-xs text-slate-400 font-medium">Conversion Rate</span>
                  <p className="text-lg font-bold text-[#4BC3C4] mt-0.5">24.8%</p>
                </div>
              </div>
              
              {/* Custom SVG Glowing Chart */}
              <div className="w-full h-36 mt-4 relative">
                <svg className="w-full h-full overflow-visible" viewBox="0 0 100 30" preserveAspectRatio="none">
                  <defs>
                    <linearGradient id="glow-area-grad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#4BC3C4" stopOpacity="0.25" />
                      <stop offset="100%" stopColor="#4BC3C4" stopOpacity="0" />
                    </linearGradient>
                  </defs>
                  
                  {/* Grid lines */}
                  <line x1="0" y1="5" x2="100" y2="5" stroke="rgba(255,255,255,0.02)" strokeWidth="0.5" />
                  <line x1="0" y1="15" x2="100" y2="15" stroke="rgba(255,255,255,0.02)" strokeWidth="0.5" />
                  <line x1="0" y1="25" x2="100" y2="25" stroke="rgba(255,255,255,0.02)" strokeWidth="0.5" />

                  {/* Area */}
                  <path 
                    d="M0,22 Q15,8 30,16 T60,4 T90,11 L100,6 L100,30 L0,30 Z" 
                    fill="url(#glow-area-grad)" 
                  />

                  {/* Neon line */}
                  <path 
                    d="M0,22 Q15,8 30,16 T60,4 T90,11 L100,6" 
                    fill="none" 
                    stroke="#4BC3C4" 
                    strokeWidth="1.5" 
                    strokeLinecap="round"
                    className="drop-shadow-[0_2px_10px_rgba(0,191,182,0.55)]"
                  />
                  
                  <circle cx="30" cy="16" r="1.5" fill="#4BC3C4" />
                  <circle cx="60" cy="4" r="1.5" fill="#ffffff" />
                  <circle cx="90" cy="11" r="1.5" fill="#4BC3C4" />
                </svg>
              </div>

              <div className="flex justify-between text-[9px] text-slate-600 font-mono mt-3 select-none">
                <span>May</span>
                <span>Jun</span>
                <span>Jul</span>
                <span>Aug</span>
                <span>Sep</span>
                <span>Oct</span>
              </div>
            </div>

          </div>
        </div>

      </section>

      {/* Social Proof Logo Cloud */}
      <section className="relative max-w-7xl mx-auto px-6 py-12 z-10 text-center border-b border-white/5">
        <p className="text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-8">
          Trusted by high-growth sales teams globally
        </p>
        <div className="flex flex-wrap items-center justify-center gap-10 md:gap-20 opacity-40">
          {[
            { name: "AETHER", path: "M10 2L2 22h20L12 2zm0 4l6 12H6l4-12z" },
            { name: "APEX", path: "M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5-10-3-10 3z" },
            { name: "CLARITY", path: "M12 2a10 10 0 1010 10A10 10 0 0012 2zm1 14h-2v-2h2zm0-4h-2V7h2z" },
            { name: "VORTEX", path: "M12 2L2 12h5v8h10v-8h5L12 2z" },
            { name: "SENTRY", path: "M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" }
          ].map((logo) => (
            <div key={logo.name} className="flex items-center gap-2 hover:opacity-100 transition-opacity duration-300 group cursor-default">
              <svg className="w-5 h-5 text-slate-400 group-hover:text-[#4BC3C4] transition-colors" fill="currentColor" viewBox="0 0 24 24">
                <path d={logo.path} />
              </svg>
              <span className="font-extrabold text-sm tracking-wider text-slate-400 group-hover:text-white transition-colors">
                {logo.name}
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* Features Section */}
      <section id="features" className="relative max-w-7xl mx-auto px-6 py-24 z-10">
        <div className="text-center mb-20">
          <h2 className="text-3xl font-extrabold text-white sm:text-5xl tracking-tight leading-tight">
            Everything you need to close more deals
          </h2>
          <p className="mt-4 text-slate-400 max-w-2xl mx-auto">
            Ditch complex legacy systems. OGClient combines high speed with beautiful analytics to supercharge conversions.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          {[
            {
              icon: FaUsers,
              title: "Lead Management",
              desc: "Instantly capture, route, and organize leads. Complete transparency from source to signature.",
              accent: "border-[#4BC3C4]/10 hover:border-[#4BC3C4]/30",
              glow: "bg-[#4BC3C4]/10 text-[#4BC3C4]"
            },
            {
              icon: FaPhoneAlt,
              title: "Smart Call Logs",
              desc: "Store detailed dial notes, log timings, and configure scheduled follow-ups seamlessly.",
              accent: "border-blue-500/10 hover:border-blue-500/30",
              glow: "bg-blue-500/10 text-blue-400"
            },
            {
              icon: FaChartLine,
              title: "Team Analytics",
              desc: "Examine lead conversion velocities, active pipelines, and individual rep performance charts.",
              accent: "border-[#4BC3C4]/10 hover:border-[#4BC3C4]/30",
              glow: "bg-[#4BC3C4]/10 text-[#4BC3C4]"
            },
          ].map(({ icon: Icon, title, desc, accent, glow }) => (
            <div 
              key={title} 
              className={`group relative rounded-2xl border bg-[#091114]/40 hover:bg-[#0b171c]/60 p-8 shadow-xl transition-all duration-300 hover:-translate-y-1.5 ${accent}`}
            >
              <div className={`w-12 h-12 rounded-xl flex items-center justify-center mb-6 transition-transform duration-300 group-hover:scale-110 ${glow}`}>
                <Icon className="w-5 h-5" />
              </div>
              <h3 className="text-lg font-bold text-white group-hover:text-[#4BC3C4] transition-colors duration-300">
                {title}
              </h3>
              <p className="mt-3 text-sm text-slate-400 leading-relaxed">{desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Interactive Feature Explorer Tabs Section */}
      <section id="demo" className="relative max-w-6xl mx-auto px-6 py-20 z-10 border-t border-white/5">
        <div className="text-center mb-12">
          <h2 className="text-3xl font-extrabold text-white tracking-tight">
            Explore the Workspace
          </h2>
          <p className="mt-3 text-slate-400">
            Click on the tabs below to preview the core interfaces of the CRM.
          </p>
        </div>

        {/* Tab Buttons */}
        <div className="flex justify-center border-b border-white/5 mb-10 max-w-md mx-auto">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex-1 pb-4 text-sm font-semibold transition-all relative ${
                activeTab === tab.id 
                  ? "text-[#4BC3C4]" 
                  : "text-slate-500 hover:text-slate-300"
              }`}
            >
              {tab.name}
              {activeTab === tab.id && (
                <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#4BC3C4] shadow-[0_0_8px_rgba(0,191,182,0.6)]" />
              )}
            </button>
          ))}
        </div>

        {/* Tab Display Panel */}
        <div className="rounded-2xl border border-white/5 bg-[#091013]/60 p-6 backdrop-blur-md min-h-[320px] transition-all duration-300">
          {activeTab === "pipeline" && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-left">
              {[
                {
                  title: "Enquiry Stage",
                  leads: [
                    { name: "Acme Corp", deal: "₹2,50,000", rep: "John" },
                    { name: "Globex Ltd", deal: "₹95,000", rep: "Sarah" }
                  ]
                },
                {
                  title: "Contacted / Pitch",
                  leads: [
                    { name: "Initech", deal: "₹4,10,000", rep: "Mike" }
                  ]
                },
                {
                  title: "Negotiation Stage",
                  leads: [
                    { name: "Umbrella Corp", deal: "₹8,50,000", rep: "John" },
                    { name: "Hooli Inc", deal: "₹3,20,000", rep: "Sarah" }
                  ]
                }
              ].map((stage) => (
                <div key={stage.title} className="rounded-xl bg-[#060b0d]/80 p-4 border border-white/5">
                  <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wide mb-3 flex items-center justify-between">
                    <span>{stage.title}</span>
                    <span className="rounded bg-white/5 px-2 py-0.5 text-[10px] text-slate-400">{stage.leads.length}</span>
                  </h4>
                  <div className="space-y-3">
                    {stage.leads.map((lead) => (
                      <div key={lead.name} className="rounded-lg bg-white/5 p-3 border border-white/5 hover:border-[#4BC3C4]/35 transition-colors cursor-pointer group">
                        <h5 className="text-sm font-bold text-white group-hover:text-[#4BC3C4] transition-colors">{lead.name}</h5>
                        <div className="flex justify-between items-center mt-2 text-xs text-slate-400">
                          <span className="font-semibold text-emerald-400">{lead.deal}</span>
                          <span className="text-[10px] bg-white/5 rounded px-1.5 py-0.5">{lead.rep}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {activeTab === "calls" && (
            <div className="space-y-4 text-left max-w-3xl mx-auto">
              <div className="flex justify-between items-center pb-2 border-b border-white/5">
                <span className="text-xs font-bold text-slate-400">Recent Call Logs</span>
                <span className="text-xs text-[#4BC3C4] font-medium">+ Add Log</span>
              </div>
              {[
                { client: "Acme Corp (John)", time: "10 mins ago", dur: "8 mins", note: "Discussed professional contract upgrades. Will sign contract by Monday." },
                { client: "Initech (Mike)", time: "2 hours ago", dur: "14 mins", note: "Pitch presentation completed. Shared pricing card layouts. Needs 2 seats." },
                { client: "Globex Ltd (Sarah)", time: "Yesterday", dur: "4 mins", note: "Follow-up callback completed. Voicemail left. Callback requested." }
              ].map((log, idx) => (
                <div key={idx} className="rounded-xl bg-[#060b0d]/80 p-4 border border-white/5 flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <h4 className="text-sm font-bold text-white">{log.client}</h4>
                    <p className="text-xs text-slate-400">{log.note}</p>
                  </div>
                  <div className="flex items-center gap-3 text-xs text-slate-500 shrink-0">
                    <span className="flex items-center gap-1"><FaClock className="w-3 h-3 text-slate-600" /> {log.dur}</span>
                    <span>•</span>
                    <span>{log.time}</span>
                  </div>
                </div>
              ))}
            </div>
          )}

          {activeTab === "reports" && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-8 text-left max-w-4xl mx-auto items-center">
              <div className="space-y-6">
                <div>
                  <h4 className="text-lg font-bold text-white">Monthly Analytics Summary</h4>
                  <p className="text-sm text-slate-400 mt-1">Real-time metrics measuring lead velocities, team responses, and average deal sizes.</p>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="rounded-xl bg-[#060b0d]/80 p-4 border border-white/5">
                    <span className="text-[10px] font-bold text-slate-500 uppercase">Avg Response Time</span>
                    <p className="text-xl font-extrabold text-white mt-1">4.2 mins</p>
                  </div>
                  <div className="rounded-xl bg-[#060b0d]/80 p-4 border border-white/5">
                    <span className="text-[10px] font-bold text-slate-500 uppercase">Lead to Close Ratio</span>
                    <p className="text-xl font-extrabold text-[#4BC3C4] mt-1">18.4%</p>
                  </div>
                </div>
              </div>
              <div className="rounded-xl bg-[#060b0d]/80 p-6 border border-white/5 text-center relative overflow-hidden">
                <div className="w-24 h-24 rounded-full border-4 border-[#4BC3C4]/20 border-t-[#4BC3C4] mx-auto flex items-center justify-center animate-[spin_3s_linear_infinite]" />
                <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 text-center mt-2">
                  <span className="text-2xl font-black text-white">82%</span>
                  <p className="text-[8px] font-bold text-slate-500 uppercase">Target Met</p>
                </div>
                <p className="text-xs text-slate-400 mt-6 font-medium">Team leads generated this month are pacing 22% ahead of last month&apos;s goal.</p>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Pricing Section */}
      <section id="pricing" className="relative border-t border-white/5 bg-slate-950/45 py-24 z-10">
        <div className="max-w-7xl mx-auto px-6">
          
          <div className="text-center mb-20">
            <h2 className="text-3xl font-extrabold text-white sm:text-5xl tracking-tight">
              Simple, transparent pricing
            </h2>
            <p className="mt-4 text-slate-400 max-w-md mx-auto">
              Start free for 14 days. No credit card required. Cancel anytime.
            </p>
          </div>

          {plansLoading ? (
            <div className="flex flex-col items-center justify-center py-16 gap-4">
              <div className="w-10 h-10 border-4 border-[#4BC3C4]/30 border-t-[#4BC3C4] rounded-full animate-spin" />
              <p className="text-sm text-slate-400 font-medium">Fetching dynamic plans...</p>
            </div>
          ) : plansError ? (
            <div className="rounded-xl border border-red-500/20 bg-red-500/5 p-6 max-w-md mx-auto text-center">
              <p className="text-sm text-red-400">{plansError}</p>
            </div>
          ) : plans.length === 0 ? (
            <div className="rounded-xl border border-white/5 bg-white/5 p-8 max-w-md mx-auto text-center">
              <p className="text-slate-400 text-sm">
                Pricing is currently being configured. Please check back soon!
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-8 max-w-6xl mx-auto items-stretch">
              {plans.map((plan, idx) => {
                const featured = idx === 1; // middle plan highlighted
                const activeFeatureKeys = Object.entries(plan.features || {})
                  .filter(([, on]) => on)
                  .map(([key]) => key);

                return (
                  <div
                    key={plan.id}
                    className={`relative rounded-2xl flex flex-col justify-between p-[1px] transition-all duration-300 ${
                      featured
                        ? "bg-gradient-to-b from-[#4BC3C4] via-[#4BC3C4]/40 to-transparent shadow-[0_0_40px_-5px_rgba(0,191,182,0.3)] md:scale-[1.03]"
                        : "bg-gradient-to-b from-white/10 to-transparent hover:from-white/20"
                    }`}
                  >
                    <div className="rounded-2xl bg-[#080e11] p-8 h-full flex flex-col justify-between">
                      {featured && (
                        <span className="absolute top-0 right-1/2 translate-x-1/2 -translate-y-1/2 rounded-full bg-[#4BC3C4] px-4 py-1 text-[10px] font-extrabold text-[#091718] shadow-lg tracking-wider uppercase select-none">
                          Most popular
                        </span>
                      )}

                      <div>
                        <h3 className="text-xl font-bold text-white mb-2">
                          {plan.name}
                        </h3>
                        
                        <div className="my-6 flex items-baseline gap-1">
                          <span className="text-4xl font-extrabold text-white">
                            ₹{Number(plan.price).toLocaleString("en-IN")}
                          </span>
                          <span className="text-slate-400 text-sm">
                            /{plan.billing_cycle === "yearly" ? "year" : "month"}
                          </span>
                        </div>

                        <p className="text-sm text-slate-400 mb-6 font-medium">
                          {plan.seat_limit ? `Up to ${plan.seat_limit} users` : "Unlimited users"}
                        </p>

                        <hr className="border-white/5 my-6" />

                        <ul className="space-y-4 mb-8">
                          {activeFeatureKeys.length === 0 ? (
                            <li className="text-sm text-slate-500 italic">— No custom features</li>
                          ) : (
                            activeFeatureKeys.map((key) => (
                              <li key={key} className="flex items-start gap-3 text-sm">
                                <FaCheckCircle
                                  className="w-4 h-4 mt-0.5 shrink-0 text-[#4BC3C4]"
                                />
                                <span className="text-slate-300">
                                  {featureLabel(key)}
                                </span>
                              </li>
                            ))
                          )}
                        </ul>
                      </div>

                      <Link
                        href={`/signup?plan=${plan.slug}`}
                        className={`inline-flex items-center justify-center rounded-xl px-6 py-3.5 text-sm font-extrabold transition-all duration-200 hover:-translate-y-0.5 active:translate-y-0 ${
                          featured
                            ? "bg-[#4BC3C4] hover:bg-[#3da8a9] text-[#091718] shadow-lg"
                            : "bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 hover:text-white"
                        }`}
                      >
                        Start free trial <FaArrowRight className="w-3.5 h-3.5 ml-2" />
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Footer Section */}
      <footer className="relative border-t border-white/5 bg-slate-950 py-16 z-10">
        <div className="max-w-7xl mx-auto px-6 flex flex-col md:flex-row items-center justify-between gap-8 text-center md:text-left">
          
          <div className="transition-transform hover:scale-[1.01]">
            <BrandLogo lightText={true} compact={true} />
          </div>

          <div className="flex flex-col md:flex-row items-center gap-4 md:gap-8 text-sm text-slate-400">
            <div className="flex items-center gap-6">
              <Link href="/login" className="hover:text-white transition-colors">Sign in</Link>
              <Link href="/signup" className="hover:text-white transition-colors">Start trial</Link>
            </div>
            <span className="hidden md:inline text-slate-700">|</span>
            <span className="text-xs text-slate-500">
              © {new Date().getFullYear()} OGClient. All rights reserved.
            </span>
          </div>

        </div>
      </footer>

      <AppFooter />

    </div>
  );
}
