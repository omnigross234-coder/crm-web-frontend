"use client";

import { useEffect } from "react";
import Link from "next/link";
import BrandLogo from "@/components/BrandLogo";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Surface unexpected render errors in the browser console for debugging
    // — this is a safety-net UI, it doesn't otherwise report anywhere.
    console.error(error);
  }, [error]);

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-background text-foreground px-4 text-center gap-6">
      <BrandLogo />
      <div>
        <p className="text-sm font-semibold uppercase tracking-widest text-red-500">Something went wrong</p>
        <h1 className="mt-2 text-2xl font-bold">An unexpected error occurred</h1>
        <p className="mt-2 text-sm text-foreground/60 max-w-sm">
          This has been logged. You can try again, or head back to a safe page.
        </p>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={reset}
          className="inline-flex items-center justify-center rounded-lg bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground hover:opacity-90 transition-opacity"
        >
          Try again
        </button>
        <Link
          href="/dashboard"
          className="inline-flex items-center justify-center rounded-lg border border-border px-5 py-2.5 text-sm font-semibold text-foreground hover:bg-input/60 transition-colors"
        >
          Go to dashboard
        </Link>
      </div>
    </div>
  );
}
