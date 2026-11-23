"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { api, ApiResponse } from "@/lib/api";
import AppFooter from "@/components/AppFooter";
import AuthHeader from "@/components/AuthHeader";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      await api.post<ApiResponse<null>>("/auth/forgot-password", { email: email.trim() });
      // Backend always returns the same generic success message whether
      // or not the email exists (enumeration protection) -- the frontend
      // shows the same "sent" state either way, on purpose.
      setSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <AuthHeader />
      <div className="flex-1 flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-sm">
          <div className="text-center mb-8">
            <h1 className="text-2xl font-bold text-foreground tracking-tight">Reset your password</h1>
            <p className="text-foreground/60 mt-1.5 text-sm">We&apos;ll email you a reset link</p>
          </div>

          <div className="bg-card rounded-2xl shadow-sm border border-border/60 p-8">
            {sent ? (
              <div className="text-center space-y-4">
                <div role="status" className="bg-green-50 border border-green-200 text-green-700 text-sm rounded-lg px-4 py-3">
                  If an account exists for <strong>{email}</strong>, a password
                  reset link has been sent. Check your inbox (and spam folder).
                </div>
                <Link
                  href="/login"
                  className="inline-flex items-center justify-center w-full bg-primary hover:brightness-110 text-primary-foreground font-semibold py-2.5 rounded-lg text-sm transition-all shadow-sm shadow-primary/20"
                >
                  Back to sign in
                </Link>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                {error && (
                  <div role="alert" className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg px-4 py-3">
                    {error}
                  </div>
                )}

                <p className="text-sm text-foreground/60">
                  Enter the email address on your account and we&apos;ll send you a
                  link to reset your password.
                </p>

                <div>
                  <label className="block text-sm font-medium text-foreground/80 mb-1.5">Email</label>
                  <input
                    required
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    autoComplete="email"
                    className="w-full px-4 py-2.5 bg-input border border-border/60 rounded-lg text-sm text-foreground placeholder:text-foreground/35 focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary transition-colors"
                    placeholder="you@company.com"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full bg-primary hover:brightness-110 disabled:opacity-50 disabled:cursor-not-allowed text-primary-foreground font-semibold py-2.5 rounded-lg text-sm transition-all shadow-sm shadow-primary/20"
                >
                  {submitting ? "Sending..." : "Send reset link"}
                </button>

                <p className="text-center text-xs text-foreground/45">
                  <Link href="/login" className="text-primary hover:brightness-110 font-medium">
                    Back to sign in
                  </Link>
                </p>
              </form>
            )}
          </div>
        </div>
      </div>
      <AppFooter />
    </div>
  );
}
