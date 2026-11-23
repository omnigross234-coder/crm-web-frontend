"use client";

import { FormEvent, Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { api, ApiResponse } from "@/lib/api";
import AppFooter from "@/components/AppFooter";
import AuthHeader from "@/components/AuthHeader";
import PasswordInput from "@/components/PasswordInput";

function ResetPasswordForm() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token") ?? "";
  const email = searchParams.get("email") ?? "";

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  const linkLooksValid = Boolean(token && email);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");

    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setSubmitting(true);
    try {
      await api.post<ApiResponse<null>>("/auth/reset-password", {
        email,
        token,
        password,
      });
      setDone(true);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "This reset link is invalid or has expired. Please request a new one."
      );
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
            <p className="text-foreground/60 mt-1.5 text-sm">Choose a new password below</p>
          </div>

          <div className="bg-card rounded-2xl shadow-sm border border-border/60 p-8">
            {!linkLooksValid ? (
              <div className="text-center space-y-4">
                <div role="alert" className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg px-4 py-3">
                  This reset link is missing required information. Please
                  request a new one from the login page.
                </div>
                <Link
                  href="/login"
                  className="inline-flex items-center justify-center w-full bg-primary hover:brightness-110 text-primary-foreground font-semibold py-2.5 rounded-lg text-sm transition-all shadow-sm shadow-primary/20"
                >
                  Back to sign in
                </Link>
              </div>
            ) : done ? (
              <div className="text-center space-y-4">
                <div role="status" className="bg-green-50 border border-green-200 text-green-700 text-sm rounded-lg px-4 py-3">
                  Your password has been reset. Please sign in with your new
                  password.
                </div>
                <Link
                  href="/login"
                  className="inline-flex items-center justify-center w-full bg-primary hover:brightness-110 text-primary-foreground font-semibold py-2.5 rounded-lg text-sm transition-all shadow-sm shadow-primary/20"
                >
                  Sign in
                </Link>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                {error && (
                  <div role="alert" className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg px-4 py-3">
                    {error}
                  </div>
                )}

                <div>
                  <label className="block text-sm font-medium text-foreground/80 mb-1.5">
                    Email
                  </label>
                  <input
                    disabled
                    value={email}
                    className="w-full px-4 py-2.5 border border-border/60 rounded-lg text-sm bg-input/50 text-foreground/50 cursor-not-allowed"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-foreground/80 mb-1.5">
                    New password
                  </label>
                  <PasswordInput
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="new-password"
                    className="px-4 py-2.5 bg-input border border-border/60 rounded-lg text-sm text-foreground placeholder:text-foreground/35 focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary transition-colors"
                    placeholder="8+ characters"
                  />
                  {password.length > 0 && (
                    <p className={`mt-1 text-xs ${password.length >= 8 ? "text-green-600" : "text-foreground/40"}`}>
                      {password.length >= 8 ? "✓ Meets the 8 character minimum" : `${8 - password.length} more character${8 - password.length === 1 ? "" : "s"} needed`}
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-sm font-medium text-foreground/80 mb-1.5">
                    Confirm new password
                  </label>
                  <PasswordInput
                    required
                    minLength={8}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    autoComplete="new-password"
                    className="px-4 py-2.5 bg-input border border-border/60 rounded-lg text-sm text-foreground placeholder:text-foreground/35 focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary transition-colors"
                    placeholder="Re-enter your new password"
                  />
                  {confirmPassword.length > 0 && (
                    <p className={`mt-1 text-xs ${confirmPassword === password ? "text-green-600" : "text-red-500"}`}>
                      {confirmPassword === password ? "✓ Passwords match" : "Passwords do not match yet"}
                    </p>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full bg-primary hover:brightness-110 disabled:opacity-50 disabled:cursor-not-allowed text-primary-foreground font-semibold py-2.5 rounded-lg text-sm transition-all shadow-sm shadow-primary/20"
                >
                  {submitting ? "Resetting..." : "Reset password"}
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

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={null}>
      <ResetPasswordForm />
    </Suspense>
  );
}
