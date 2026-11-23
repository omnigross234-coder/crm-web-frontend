"use client";

import { FormEvent, Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { api, ApiResponse } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import AppFooter from "@/components/AppFooter";
import AuthHeader from "@/components/AuthHeader";
import PasswordInput from "@/components/PasswordInput";

interface Plan {
  id: number;
  name: string;
  slug: string;
  price: string;
  billing_cycle: string;
}

interface TrialSignupResponse {
  client: { id: number; name: string; slug: string; status: string };
  subscription: { status: string; trial_ends_at: string | null };
  token: string;
}

function SignupForm() {
  const { login, user, loading: authLoading } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const preselectedPlan = searchParams.get("plan") ?? "";

  const [plans, setPlans] = useState<Plan[]>([]);
  const [plansLoading, setPlansLoading] = useState(true);

  const [form, setForm] = useState({
    companyName: "",
    adminName: "",
    adminEmail: "",
    adminPassword: "",
    planSlug: preselectedPlan,
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!authLoading && user) router.replace("/dashboard");
  }, [authLoading, user, router]);

  useEffect(() => {
    let cancelled = false;
    async function fetchPlans() {
      try {
        const res = await api.get<ApiResponse<Plan[]>>("/billing/plans");
        if (cancelled) return;
        setPlans(res.data);
        setForm((f) => (f.planSlug ? f : { ...f, planSlug: res.data[0]?.slug ?? "" }));
      } catch {
        // Non-fatal -- select falls back to whatever was pre-selected via
        // the URL, or stays empty and submit validation catches it.
      } finally {
        if (!cancelled) setPlansLoading(false);
      }
    }
    void fetchPlans();
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");

    if (!form.planSlug) {
      setError("Please select a plan.");
      return;
    }
    if (form.adminPassword.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }

    setSubmitting(true);
    try {
      await api.post<ApiResponse<TrialSignupResponse>>("/trial/signup", {
        company_name: form.companyName.trim(),
        admin_name: form.adminName.trim(),
        admin_email: form.adminEmail.trim(),
        admin_password: form.adminPassword,
        plan_slug: form.planSlug,
      });

      // Re-authenticate through the exact same login flow the rest of the
      // app already uses (also handles token storage + redirect to
      // /dashboard) rather than wiring the signup response's own token
      // into auth state a second, parallel way.
      await login(form.adminEmail.trim(), form.adminPassword);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Signup failed. Please try again.");
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <AuthHeader />
      <div className="flex-1 flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-md">
          <div className="text-center mb-8">
            <h1 className="text-2xl font-bold text-foreground tracking-tight">Start your free trial</h1>
            <p className="text-foreground/60 mt-1.5 text-sm">
              14 days, full access, no card required
            </p>
          </div>

          <div className="bg-card rounded-2xl shadow-sm border border-border/60 p-8">
            <form onSubmit={handleSubmit} className="space-y-4">
              {error && (
                <div role="alert" className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg px-4 py-3">
                  {error}
                </div>
              )}

              <div>
                <label className="block text-sm font-medium text-foreground/80 mb-1.5">Company name</label>
                <input
                  required
                  value={form.companyName}
                  onChange={(e) => setForm({ ...form, companyName: e.target.value })}
                  className="w-full px-4 py-2.5 bg-input border border-border/60 rounded-lg text-sm text-foreground placeholder:text-foreground/35 focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary transition-colors"
                  placeholder="Acme Pvt Ltd"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-foreground/80 mb-1.5">Your name</label>
                <input
                  required
                  value={form.adminName}
                  onChange={(e) => setForm({ ...form, adminName: e.target.value })}
                  className="w-full px-4 py-2.5 bg-input border border-border/60 rounded-lg text-sm text-foreground placeholder:text-foreground/35 focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary transition-colors"
                  placeholder="Jane Doe"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-foreground/80 mb-1.5">Work email</label>
                <input
                  required
                  type="email"
                  value={form.adminEmail}
                  onChange={(e) => setForm({ ...form, adminEmail: e.target.value })}
                  autoComplete="email"
                  className="w-full px-4 py-2.5 bg-input border border-border/60 rounded-lg text-sm text-foreground placeholder:text-foreground/35 focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary transition-colors"
                  placeholder="jane@acme.com"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-foreground/80 mb-1.5">Password</label>
                <PasswordInput
                  required
                  minLength={8}
                  value={form.adminPassword}
                  onChange={(e) => setForm({ ...form, adminPassword: e.target.value })}
                  autoComplete="new-password"
                  className="px-4 py-2.5 bg-input border border-border/60 rounded-lg text-sm text-foreground placeholder:text-foreground/35 focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary transition-colors"
                  placeholder="8+ characters"
                />
                {form.adminPassword.length > 0 && (
                  <p className={`mt-1 text-xs ${form.adminPassword.length >= 8 ? "text-green-600" : "text-foreground/40"}`}>
                    {form.adminPassword.length >= 8
                      ? "✓ Meets the 8 character minimum"
                      : `${8 - form.adminPassword.length} more character${8 - form.adminPassword.length === 1 ? "" : "s"} needed`}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-sm font-medium text-foreground/80 mb-1.5">Plan</label>
                <select
                  required
                  value={form.planSlug}
                  onChange={(e) => setForm({ ...form, planSlug: e.target.value })}
                  disabled={plansLoading}
                  className="w-full px-4 py-2.5 bg-input border border-border/60 rounded-lg text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary transition-colors"
                >
                  {plansLoading && <option>Loading plans...</option>}
                  {!plansLoading && plans.length === 0 && <option value="">No plans available</option>}
                  {plans.map((plan) => (
                    <option key={plan.id} value={plan.slug}>
                      {plan.name} -- Rs.{Number(plan.price).toLocaleString("en-IN")}/
                      {plan.billing_cycle === "yearly" ? "yr" : "mo"}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full bg-primary hover:brightness-110 disabled:opacity-50 disabled:cursor-not-allowed text-primary-foreground font-semibold py-2.5 rounded-lg text-sm transition-all shadow-sm shadow-primary/20"
              >
                {submitting ? "Creating your account..." : "Start free trial"}
              </button>

              <p className="text-center text-xs text-foreground/45">
                Already have an account?{" "}
                <Link href="/login" className="text-primary hover:brightness-110 font-medium">
                  Sign in
                </Link>
              </p>
            </form>
          </div>
        </div>
      </div>
      <AppFooter />
    </div>
  );
}

export default function SignupPage() {
  return (
    <Suspense fallback={null}>
      <SignupForm />
    </Suspense>
  );
}
