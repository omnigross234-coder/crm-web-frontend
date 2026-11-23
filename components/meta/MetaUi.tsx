"use client";

// Shared building blocks for the Meta Lead Ads screens (Phase 9). Status is
// always text + icon, never colour alone; loading/empty/error states are
// explicit so no Meta screen can render blank.

import { ReactNode, useId, useRef, KeyboardEvent } from "react";
import {
  FaCheckCircle,
  FaExclamationTriangle,
  FaTimesCircle,
  FaInfoCircle,
  FaMinusCircle,
  FaSyncAlt,
} from "react-icons/fa";
import { useAuth } from "@/lib/auth";
import type { MetaUiError } from "@/lib/meta";

export type Tone = "ok" | "warn" | "bad" | "info" | "neutral" | "busy";

const TONE_CLASS: Record<Tone, string> = {
  ok: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/25",
  warn: "bg-amber-500/10 text-amber-800 dark:text-amber-300 border-amber-500/30",
  bad: "bg-red-500/10 text-red-700 dark:text-red-400 border-red-500/25",
  info: "bg-primary/10 text-primary border-primary/25",
  neutral: "bg-foreground/5 text-foreground/75 border-border/60",
  busy: "bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/25",
};

const TONE_ICON: Record<Tone, ReactNode> = {
  ok: <FaCheckCircle aria-hidden="true" className="w-3 h-3" />,
  warn: <FaExclamationTriangle aria-hidden="true" className="w-3 h-3" />,
  bad: <FaTimesCircle aria-hidden="true" className="w-3 h-3" />,
  info: <FaInfoCircle aria-hidden="true" className="w-3 h-3" />,
  neutral: <FaMinusCircle aria-hidden="true" className="w-3 h-3" />,
  busy: <FaSyncAlt aria-hidden="true" className="w-3 h-3" />,
};

export function Pill({ tone, children }: { tone: Tone; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-semibold ${TONE_CLASS[tone]}`}>
      {TONE_ICON[tone]}
      {children}
    </span>
  );
}

// ── Status → pill mappings ────────────────────────────────────────────────

export function PageStatusPill({ status }: { status: string | null }) {
  switch (status) {
    case "connected": return <Pill tone="ok">Connected</Pill>;
    case "needs_reauth": return <Pill tone="warn">Needs reconnecting</Pill>;
    case "error": return <Pill tone="bad">Error</Pill>;
    case "disconnected": return <Pill tone="neutral">Disconnected</Pill>;
    default: return <Pill tone="neutral">Unknown</Pill>;
  }
}

export function SubscriptionPill({ status, pageStatus }: { status: string | null; pageStatus?: string | null }) {
  if (pageStatus && pageStatus !== "connected") return <Pill tone="neutral">Not receiving leads</Pill>;
  switch (status) {
    case "subscribed": return <Pill tone="ok">Receiving leads</Pill>;
    case "unsubscribed": return <Pill tone="warn">Not subscribed</Pill>;
    case "failed": return <Pill tone="bad">Subscription error</Pill>;
    default: return <Pill tone="neutral">Subscription unknown</Pill>;
  }
}

export function ConnectionStatusPill({ status }: { status: string | null }) {
  switch (status) {
    case "connected":
    case "healthy": return <Pill tone="ok">Connected</Pill>;
    case "needs_reauth": return <Pill tone="warn">Needs reconnecting</Pill>;
    case "revoked": return <Pill tone="bad">Access revoked</Pill>;
    case "error": return <Pill tone="bad">Error</Pill>;
    case "disconnected": return <Pill tone="neutral">Disconnected</Pill>;
    default: return <Pill tone="neutral">Unknown</Pill>;
  }
}

export function SyncStatusPill({ status }: { status: string | null }) {
  switch (status) {
    case "queued": return <Pill tone="info">Queued</Pill>;
    case "running": return <Pill tone="busy">Running</Pill>;
    case "paused": return <Pill tone="warn">Paused — more to do</Pill>;
    case "failed": return <Pill tone="bad">Failed</Pill>;
    case "completed": return <Pill tone="ok">Completed</Pill>;
    case "cancelled": return <Pill tone="neutral">Cancelled</Pill>;
    default: return <Pill tone="neutral">Unknown</Pill>;
  }
}

export function SubmissionStatusPill({ status }: { status: string | null }) {
  switch (status) {
    case "imported": return <Pill tone="ok">Imported</Pill>;
    case "linked_existing": return <Pill tone="ok">Linked to existing lead</Pill>;
    case "quarantined": return <Pill tone="warn">Needs attention</Pill>;
    case "dead_letter": return <Pill tone="bad">Retries exhausted</Pill>;
    case "retrying": return <Pill tone="busy">Retrying</Pill>;
    case "processing":
    case "pending": return <Pill tone="busy">Processing</Pill>;
    default: return <Pill tone="neutral">Unknown</Pill>;
  }
}

export function EventStatusPill({ status }: { status: string | null }) {
  switch (status) {
    case "processed": return <Pill tone="ok">Processed</Pill>;
    case "received": return <Pill tone="info">Received</Pill>;
    case "processing":
    case "retrying": return <Pill tone="busy">{status === "retrying" ? "Retrying" : "Processing"}</Pill>;
    case "quarantined": return <Pill tone="warn">Quarantined</Pill>;
    case "dead_letter": return <Pill tone="bad">Retries exhausted</Pill>;
    case "ignored": return <Pill tone="neutral">Ignored</Pill>;
    default: return <Pill tone="neutral">Unknown</Pill>;
  }
}

// ── Layout pieces ──────────────────────────────────────────────────────────

export function Card({ title, description, actions, children }: { title?: ReactNode; description?: ReactNode; actions?: ReactNode; children: ReactNode }) {
  return (
    <section className="bg-card border border-border/50 rounded-2xl shadow-sm overflow-hidden">
      {(title || actions) && (
        <div className="px-5 py-4 border-b border-border/50 bg-input/30 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            {title && <h2 className="font-bold text-foreground text-sm">{title}</h2>}
            {description && <p className="mt-0.5 text-xs text-foreground/70">{description}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      <div className="p-5">{children}</div>
    </section>
  );
}

export function Notice({ tone, children, onDismiss }: { tone: "success" | "error" | "warning" | "info"; children: ReactNode; onDismiss?: () => void }) {
  const cls =
    tone === "success" ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300" :
    tone === "error" ? "border-red-500/30 bg-red-500/10 text-red-800 dark:text-red-300" :
    tone === "warning" ? "border-amber-500/30 bg-amber-500/10 text-amber-900 dark:text-amber-200" :
    "border-primary/30 bg-primary/10 text-foreground";
  const Icon = tone === "success" ? FaCheckCircle : tone === "error" ? FaTimesCircle : tone === "warning" ? FaExclamationTriangle : FaInfoCircle;
  return (
    <div role={tone === "error" ? "alert" : "status"} className={`flex items-start gap-3 rounded-xl border px-4 py-3 text-sm ${cls}`}>
      <Icon aria-hidden="true" className="mt-0.5 w-4 h-4 flex-shrink-0" />
      <div className="flex-1 min-w-0">{children}</div>
      {onDismiss && (
        <button type="button" onClick={onDismiss} className="text-xs font-semibold underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-primary rounded">
          Dismiss
        </button>
      )}
    </div>
  );
}

export function Loading({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-3 py-10" role="status" aria-live="polite">
      <div className="w-5 h-5 border-2 border-primary border-t-transparent rounded-full animate-spin motion-reduce:animate-none" />
      <span className="text-sm text-foreground/70">{label}</span>
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="py-10 text-center">
      <p className="text-sm font-semibold text-foreground">{title}</p>
      {children && <div className="mt-1 text-xs text-foreground/70 max-w-md mx-auto">{children}</div>}
    </div>
  );
}

/**
 * Error state for a whole panel. A non-website session gets a sign-out
 * action (signing in again on the website issues a website token); nothing
 * else is attempted as a fallback.
 */
export function ErrorPanel({ error, onRetry }: { error: MetaUiError; onRetry?: () => void }) {
  const { logout } = useAuth();
  const retryable = error.kind === "network" || error.kind === "unavailable" || error.kind === "rate_limited";
  return (
    <div role="alert" className="flex flex-col items-center gap-3 py-10 text-center">
      <FaExclamationTriangle aria-hidden="true" className="w-5 h-5 text-amber-600 dark:text-amber-400" />
      <p className="text-sm text-foreground max-w-lg">{error.message}</p>
      <div className="flex gap-2">
        {error.kind === "website_required" && <Button onClick={logout}>Sign out</Button>}
        {onRetry && (retryable || error.kind === "not_found" || error.kind === "conflict") && (
          <Button variant="secondary" onClick={onRetry}>Try again</Button>
        )}
      </div>
    </div>
  );
}

export function Button({
  children,
  onClick,
  variant = "primary",
  disabled,
  busy,
  type = "button",
  ariaLabel,
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: "primary" | "secondary" | "danger" | "ghost";
  disabled?: boolean;
  busy?: boolean;
  type?: "button" | "submit";
  ariaLabel?: string;
}) {
  const cls =
    variant === "primary" ? "bg-primary text-primary-foreground hover:brightness-110" :
    variant === "danger" ? "bg-red-600 text-white hover:bg-[#b91c1c]" :
    variant === "ghost" ? "text-primary hover:bg-primary/10" :
    "border border-border bg-card text-foreground hover:bg-input/60";
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      aria-label={ariaLabel}
      className={`inline-flex items-center justify-center gap-2 rounded-xl px-3.5 py-2 min-h-9 pointer-coarse:min-h-11 text-sm font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${cls}`}
    >
      {busy ? "Working…" : children}
    </button>
  );
}

/** Accessible tablist: arrow keys move between tabs (WAI-ARIA pattern). */
export function Tabs<T extends string>({ tabs, value, onChange, label }: { tabs: { id: T; label: string; badge?: number }[]; value: T; onChange: (id: T) => void; label: string }) {
  const baseId = useId();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  function onKey(e: KeyboardEvent, i: number) {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft" && e.key !== "Home" && e.key !== "End") return;
    e.preventDefault();
    const next = e.key === "Home" ? 0 : e.key === "End" ? tabs.length - 1 : (i + (e.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
    refs.current[next]?.focus();
    onChange(tabs[next].id);
  }
  return (
    <div role="tablist" aria-label={label} className="relative flex gap-1 overflow-x-auto rounded-2xl border border-border/50 bg-card p-1 shadow-sm">
      {tabs.map((t, i) => {
        const selected = t.id === value;
        return (
          <button
            key={t.id}
            ref={(el) => { refs.current[i] = el; }}
            id={`${baseId}-${t.id}`}
            role="tab"
            type="button"
            aria-selected={selected}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(t.id)}
            onKeyDown={(e) => onKey(e, i)}
            className={`flex-shrink-0 inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
              selected ? "bg-primary/15 text-primary" : "text-foreground/70 hover:bg-input/60 hover:text-foreground"
            }`}
          >
            {t.label}
            {t.badge !== undefined && t.badge > 0 && (
              <span className="rounded-full bg-amber-500/20 px-1.5 text-[11px] font-bold text-amber-800 dark:text-amber-300">
                {t.badge}
                <span className="sr-only"> need attention</span>
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-xs font-bold text-foreground/70 uppercase tracking-wider">{label}</span>
      {children}
      {hint && <span className="text-xs text-foreground/65">{hint}</span>}
    </div>
  );
}

export const inputClass =
  "w-full rounded-xl border border-border bg-input/40 px-3 py-2 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-60";

export function Stat({ label, value, tone = "neutral", hint }: { label: string; value: number | string; tone?: Tone; hint?: string }) {
  const valueTone = tone === "bad" ? "text-red-700 dark:text-red-400" : tone === "warn" ? "text-amber-800 dark:text-amber-300" : "text-foreground";
  return (
    <div className="bg-card border border-border/50 rounded-2xl p-4 shadow-sm">
      <p className="text-xs font-bold text-foreground/70 uppercase tracking-wider">{label}</p>
      <p className={`mt-2 text-2xl font-bold ${valueTone}`}>{value}</p>
      {hint && <p className="mt-1 text-xs text-foreground/65">{hint}</p>}
    </div>
  );
}
