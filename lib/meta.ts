// Meta Lead Ads management (Phase 9): typed helpers over the existing
// Laravel Meta APIs. Website-only — the backend requires a `client:website`
// token, role checks and tenant ownership on every route; nothing here is a
// security boundary. Two scopes share one shape:
//   tenant   → /meta/*        (Client Admin, own tenant; never sends client_id)
//   platform → /admin/meta/*  (Super Admin; optional client_id *filter* only)
// Responses are the backend's allowlisted presenters: no tokens, payloads,
// answers or Meta error text exist in them, and nothing here is persisted.

import { api, ApiError, ApiResponse } from "./api";

export type MetaScope = "tenant" | "platform";

export interface SafeError {
  category: string;
  code: string | null;
  at: string | null;
}

export interface MetaConnection {
  client_id?: number;
  id: number;
  meta_user_id: string | null;
  meta_user_name: string | null;
  status: "connected" | "healthy" | "needs_reauth" | "revoked" | "error" | "disconnected" | null;
  needs_reconnect: boolean;
  granted_scopes: string[];
  token_expires_at: string | null;
  data_access_expires_at: string | null;
  connected_at: string | null;
  last_validated_at: string | null;
  last_successful_api_call_at: string | null;
  last_error: SafeError | null;
  disconnected_at: string | null;
}

export type PageStatus = "connected" | "needs_reauth" | "error" | "disconnected";
export type SubscriptionStatus = "unknown" | "subscribed" | "unsubscribed" | "failed";

export interface MetaPage {
  client_id?: number;
  id: number;
  page_id: string;
  name: string | null;
  meta_connection_id: number | null;
  status: PageStatus | null;
  subscription_status: SubscriptionStatus | null;
  subscribed_fields: string[];
  subscription_attempted_at: string | null;
  subscribed_at: string | null;
  subscription_verified_at: string | null;
  subscription_error: SafeError | null;
  connected_at: string | null;
  disconnected_at: string | null;
  last_webhook_at: string | null;
  last_lead_at: string | null;
  last_successful_api_call_at: string | null;
  last_error: SafeError | null;
}

export interface AvailablePage {
  page_id: string;
  name: string | null;
  can_retrieve_leads: boolean;
  can_manage_subscription: boolean;
  state: "available" | "connected" | "owned_disconnected" | "unavailable";
}

export interface MetaForm {
  client_id?: number;
  id: number;
  form_id: string;
  name: string | null;
  meta_page_id: number;
  import_enabled: boolean;
  last_seen_at: string | null;
}

export type SyncStatus = "queued" | "running" | "paused" | "failed" | "completed" | "cancelled";

export interface MetaSyncRun {
  client_id?: number;
  id: number;
  meta_page_id: number;
  meta_form_id: number | null;
  type: string | null;
  status: SyncStatus | null;
  range_from: string | null;
  range_to: string | null;
  checkpoint_at: string | null;
  resume_from: string | null;
  counts: { fetched: number; imported: number; linked: number; duplicate: number; quarantined: number; failed_attempts: number };
  limits: { max_leads: number; graph_requests_used: number; max_graph_requests: number };
  attempts: number;
  next_attempt_at: string | null;
  last_error: SafeError | null;
  requested_by: number | null;
  started_at: string | null;
  completed_at: string | null;
  cancelled_at: string | null;
  created_at: string | null;
}

export type SubmissionStatus = "pending" | "processing" | "retrying" | "imported" | "linked_existing" | "quarantined" | "dead_letter";

export interface MetaSubmission {
  client_id?: number | null;
  id: number;
  leadgen_id: string;
  page_id: string | null;
  form_id: string | null;
  ad_id: string | null;
  adset_id: string | null;
  channel: "webhook" | "historical_sync" | null;
  status: SubmissionStatus | null;
  quarantine_reason: string | null;
  last_error: SafeError | null;
  detail: string | null;
  attempts: number;
  next_attempt_at: string | null;
  lead_id: number | null;
  meta_sync_run_id: number | null;
  delivery_count: number;
  meta_created_at: string | null;
  processed_at: string | null;
  answers_purged: boolean;
  created_at: string | null;
}

export type EventStatus = "received" | "processing" | "retrying" | "processed" | "quarantined" | "dead_letter" | "ignored";

export interface MetaEvent {
  id: number;
  payload_sha256: string;
  object: string | null;
  entry_count: number;
  delivery_count: number;
  status: EventStatus | null;
  quarantine_reason: string | null;
  recovery_policy: "automatic" | "manual" | "terminal" | null;
  unresolved_leads: number | null;
  last_error: SafeError | null;
  attempts: number;
  next_attempt_at: string | null;
  received_at: string | null;
  processed_at: string | null;
  payload_purged: boolean;
}

export interface SyncGap {
  sync_run_id: number;
  status: string;
  uncovered_from: string | null;
  uncovered_to: string | null;
  reason: string | null;
}

export interface MetaMetrics {
  submissions: { quarantined: number; dead_letter: number; retrying: number; quarantined_24h: number };
  sync_runs: { pending: number; active: number; paused: number; failed: number; failed_24h: number; gaps: SyncGap[] };
  pages: { needs_reauth: number; connected_unhealthy_subscription: number };
  /** Platform (Super Admin) only. */
  webhook_events?: { pending: number; processing: number; retrying: number; quarantined: number; dead_letter: number; dead_letter_24h: number; backlog_older_than_15m: number };
  expired_leases?: { events: number; sync_runs: number; submissions: number };
}

export interface Paged<T> {
  data: T[];
  meta: { current_page: number; per_page: number; total: number; last_page: number };
}

// ── API ────────────────────────────────────────────────────────────────────

function query(params: Record<string, string | number | boolean | null | undefined>): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== null && v !== undefined && v !== "") q.set(k, String(v));
  }
  const s = q.toString();
  return s ? `?${s}` : "";
}

const base = (scope: MetaScope) => (scope === "tenant" ? "/meta" : "/admin/meta");
const id = (n: number) => encodeURIComponent(String(n));

/** Tenant list endpoints return arrays; platform ones are paginated. */
async function listOrPage<T>(scope: MetaScope, path: string, clientId?: number | null): Promise<T[]> {
  if (scope === "tenant") {
    return (await api.get<ApiResponse<T[]>>(`/meta${path}`)).data;
  }
  return (await api.get<Paged<T>>(`/admin/meta${path}${query({ client_id: clientId, per_page: 100 })}`)).data;
}

export const metaApi = {
  // Connection + OAuth (tenant only: the backend lets only a Client Admin connect Meta)
  connections: (scope: MetaScope, clientId?: number | null) => listOrPage<MetaConnection>(scope, "/connections", clientId),
  disconnectConnection: (scope: MetaScope, connectionId: number) =>
    scope === "tenant"
      ? api.delete<ApiResponse<MetaConnection>>(`/meta/connections/${id(connectionId)}`)
      : api.post<ApiResponse<MetaConnection>>(`/admin/meta/connections/${id(connectionId)}/disconnect`, {}),
  oauthStart: () => api.post<ApiResponse<{ authorization_url: string; expires_at: string }>>("/meta/oauth/start", {}),
  oauthComplete: (attempt: string, completion: string) =>
    api.post<ApiResponse<MetaConnection>>("/meta/oauth/complete", { attempt, completion }),
  availablePages: (connectionId: number) =>
    api.get<ApiResponse<AvailablePage[]>>(`/meta/connections/${id(connectionId)}/available-pages`),
  connectPage: (connectionId: number, pageId: string) =>
    api.post<ApiResponse<MetaPage>>(`/meta/connections/${id(connectionId)}/pages`, { page_id: pageId }),

  // Pages
  pages: (scope: MetaScope, clientId?: number | null) => listOrPage<MetaPage>(scope, "/pages", clientId),
  disconnectPage: (scope: MetaScope, pageId: number) => api.post<ApiResponse<MetaPage>>(`${base(scope)}/pages/${id(pageId)}/disconnect`, {}),
  subscribePage: (scope: MetaScope, pageId: number) => api.post<ApiResponse<MetaPage>>(`${base(scope)}/pages/${id(pageId)}/subscribe`, {}),
  verifySubscription: (scope: MetaScope, pageId: number) =>
    api.post<ApiResponse<MetaPage>>(`${base(scope)}/pages/${id(pageId)}/verify-subscription`, {}),

  // Forms: read-only, server-verified per Page (no client-side registration).
  forms: (scope: MetaScope, pageId: number) => api.get<ApiResponse<MetaForm[]>>(`${base(scope)}/pages/${id(pageId)}/forms`),

  // Historical sync
  syncRuns: (scope: MetaScope, page = 1, clientId?: number | null) =>
    api.get<Paged<MetaSyncRun>>(`${base(scope)}/sync-runs${query({ page, per_page: 20, client_id: scope === "platform" ? clientId : null })}`),
  syncRun: (scope: MetaScope, runId: number) => api.get<ApiResponse<MetaSyncRun>>(`${base(scope)}/sync-runs/${id(runId)}`),
  startSync: (scope: MetaScope, formId: number, from: string, to: string) =>
    api.post<ApiResponse<MetaSyncRun>>(`${base(scope)}/sync-runs`, { form_id: formId, from, to }),
  cancelSync: (scope: MetaScope, runId: number) => api.post<ApiResponse<MetaSyncRun>>(`${base(scope)}/sync-runs/${id(runId)}/cancel`, {}),
  resumeSync: (scope: MetaScope, runId: number) => api.post<ApiResponse<MetaSyncRun>>(`${base(scope)}/sync-runs/${id(runId)}/resume`, {}),

  // Recovery
  submissions: (scope: MetaScope, status: SubmissionStatus, page = 1, clientId?: number | null) =>
    api.get<Paged<MetaSubmission>>(
      `${base(scope)}/submissions${query({ status, page, per_page: 25, client_id: scope === "platform" ? clientId : null })}`
    ),
  replaySubmission: (scope: MetaScope, submissionId: number) =>
    api.post<ApiResponse<MetaSubmission>>(`${base(scope)}/submissions/${id(submissionId)}/replay`, {}),

  // Health
  tenantSummary: () => api.get<ApiResponse<MetaMetrics>>("/meta/recovery/summary"),
  platformHealth: () => api.get<ApiResponse<MetaMetrics>>("/admin/meta/health"),
  reconcile: () =>
    api.post<ApiResponse<{ pages_checked: number; needs_reauth: number; unsubscribed: number; repaired: number; connections_expired: number }>>(
      "/admin/meta/health/reconcile",
      {}
    ),

  // Webhook events (Super Admin only)
  events: (filter: { status?: EventStatus; replayable?: boolean }, page = 1) =>
    api.get<Paged<MetaEvent>>(`/admin/meta/events${query({ status: filter.status, replayable: filter.replayable ? 1 : null, page, per_page: 25 })}`),
  replayEvent: (eventId: number) => api.post<ApiResponse<MetaEvent>>(`/admin/meta/events/${id(eventId)}/replay`, {}),
};

// ── Errors ─────────────────────────────────────────────────────────────────

export type MetaErrorKind =
  | "website_required"
  | "forbidden"
  | "not_found"
  | "conflict"
  | "validation"
  | "rate_limited"
  | "unavailable"
  | "network"
  | "session";

export interface MetaUiError {
  kind: MetaErrorKind;
  code: string | null;
  message: string;
}

/**
 * Fixed, user-safe text per backend error code. Anything else falls back to
 * a per-status message; 5xx/network text is never taken from the response.
 */
const CODE_MESSAGES: Record<string, string> = {
  website_session_required:
    "Meta management is only available in a website session. Sign out and sign in again on the website to continue.",
  forbidden: "Only a Client Admin can connect Meta for this account.",
  already_processed: "This lead was already imported. Nothing was changed.",
  in_progress: "This item is already being processed.",
  ownership_changed:
    "This lead's Facebook Page is now connected to a different account, so it can't be processed here. Page ownership is never transferred automatically.",
  page_already_connected:
    "This Facebook Page is already connected to another account and can't be connected here. Contact support if you believe this is wrong.",
  not_replayable: "This item can't be replayed: Meta sent it without the identifiers needed to process it, or it changed state. Refresh and check again.",
  nothing_to_replay: "Nothing left to replay: every lead from this event is already resolved or being reprocessed.",
  sync_already_active: "A sync for this Lead Form is already in progress. Wait for it to finish or cancel it first.",
  too_many_active_syncs: "Too many syncs are running right now. Wait for one to finish, then try again.",
  sync_state_changed: "This sync changed state. Refresh and try again.",
  sync_not_active: "Only a queued or running sync can be cancelled.",
  sync_not_resumable: "Only a paused or failed sync can be resumed.",
  page_not_ready: "Reconnect this Facebook Page before resuming this sync.",
  absolute_limit_reached: "This sync reached its maximum size. Start a new sync with a narrower date range for the rest.",
  needs_reauth: "This Meta connection needs to be reconnected. Use “Reconnect Meta”.",
  reauthorization_required: "This Page needs Meta to be reconnected before it can be managed.",
  page_not_connected: "Connect this Facebook Page first.",
  page_token_unavailable: "Meta didn't provide access for this Page. Reconnect Meta and select the Page again.",
  missing_permissions: "Required Meta permissions weren't granted. Reconnect Meta and allow all requested permissions.",
  insufficient_page_role: "Your Meta account needs permission to advertise on this Page.",
  insufficient_permissions: "Your Meta account lacks the Page role needed to manage Lead Ads for this Page.",
  page_not_accessible: "This Page isn't available to the connected Meta account.",
  form_not_accessible: "This Lead Form couldn't be read with this Page. Check that the form belongs to this Page.",
  form_not_available: "This Lead Form isn't available for this Page.",
  subscription_failed: "Meta didn't confirm the Lead Ads subscription for this Page. Try again shortly.",
  meta_unavailable: "Meta is temporarily unavailable. Please try again shortly.",
  invalid_attempt: "This Meta connection attempt is no longer valid. Start again with “Connect Meta”.",
  completion_expired: "This Meta connection attempt expired. Start again with “Connect Meta”.",
};

/** Reasons the backend puts in the OAuth return fragment (`#meta_oauth=error&reason=…`). */
const OAUTH_REASON_MESSAGES: Record<string, string> = {
  invalid_state: "The Meta sign-in link expired or was already used. Start again with “Connect Meta”.",
  meta_not_configured: "Meta integration isn't configured on the server yet. Contact support.",
  authorization_denied: "Meta authorization was cancelled or denied.",
  missing_code: "Meta didn't complete the authorization. Please try again.",
  missing_permissions: "Required Meta permissions weren't granted. Try again and allow all requested permissions.",
  token_exchange_failed: "Meta didn't return the access needed. Please try again.",
  token_invalid: "Meta returned an authorization that couldn't be verified. Please try again.",
  meta_error: "Meta couldn't complete the authorization. Please try again.",
  initiator_not_allowed: "The account that started this connection can no longer connect Meta.",
};

export function oauthReasonMessage(reason: string | null): string {
  return (reason && OAUTH_REASON_MESSAGES[reason]) || "Meta couldn't complete the connection. Please try again.";
}

export function toMetaError(err: unknown): MetaUiError {
  if (!(err instanceof ApiError)) {
    return { kind: "network", code: null, message: "Couldn't reach the server. Check your connection and try again." };
  }
  const code = err.code;
  const known = code ? CODE_MESSAGES[code] : undefined;

  if (err.status === 401) return { kind: "session", code, message: "Your session has expired. Please sign in again." };
  if (err.status === 403) {
    return code === "website_session_required"
      ? { kind: "website_required", code, message: CODE_MESSAGES.website_session_required }
      : { kind: "forbidden", code, message: known ?? "You don't have permission to manage Meta for this account." };
  }
  if (err.status === 404) return { kind: "not_found", code, message: "This item is no longer available, or you don't have access to it." };
  if (err.status === 429) return { kind: "rate_limited", code, message: "Too many requests. Please wait a minute and try again." };
  if (err.status >= 500) {
    return { kind: "unavailable", code, message: code === "meta_unavailable" ? CODE_MESSAGES.meta_unavailable : "The service is temporarily unavailable. Please try again." };
  }
  // 409 / 422: our backend's own messages are written for users (never
  // Meta's text); still prefer the fixed copy above when the code is known.
  const kind: MetaErrorKind = err.status === 409 ? "conflict" : "validation";
  const server = err.serverMessage && err.serverMessage.length <= 300 ? err.serverMessage : null;
  // Laravel field validation puts the specific problem in `data`, which
  // ApiError.message already prefers.
  const validation = code === null && err.status === 422 ? err.message : null;
  return { kind, code, message: known ?? validation ?? server ?? "This request couldn't be completed." };
}

// ── Display rules (UX only; the backend decides) ───────────────────────────

/**
 * Mirrors MetaQuarantineReason::recoveryPolicy() === 'terminal'. Used only to
 * hide the Replay button; a replay of such an item is refused by the backend
 * (409 not_replayable) regardless.
 */
export const TERMINAL_REASONS = ["malformed_payload", "missing_identifiers", "unsupported_event", "context_mismatch"];

export function isSubmissionReplayable(s: MetaSubmission): boolean {
  if (s.status === "dead_letter") return true;
  return s.status === "quarantined" && !TERMINAL_REASONS.includes(s.quarantine_reason ?? "");
}

export function isEventReplayable(e: MetaEvent): boolean {
  if (e.status === "dead_letter") return true;
  if (e.status === "quarantined") return e.recovery_policy !== null && e.recovery_policy !== "terminal";
  if (e.status === "processed") return (e.unresolved_leads ?? 0) > 0;
  return false;
}

const AUTOMATIC_REASONS = ["unknown_page", "page_not_connected", "token_unavailable"];

export const REASON_LABELS: Record<string, string> = {
  unknown_page: "Facebook Page wasn't connected when the lead arrived",
  page_not_connected: "Facebook Page was disconnected",
  token_unavailable: "Page access needed reconnecting",
  page_ownership_conflict: "Page now belongs to a different account",
  contact_conflict: "Phone and email match two different CRM leads",
  missing_contact_fields: "Lead has no usable phone or email",
  crm_validation_failed: "Lead didn't pass CRM field rules",
  lead_not_found: "Meta couldn't find the lead yet",
  lead_access_denied: "Meta denied access to the lead",
  unknown_form: "Lead Form isn't registered",
  integration_missing: "Meta integration missing",
  invalid_asset: "Invalid Meta asset",
  ambiguous_asset: "Ambiguous Meta asset",
  tenant_resolution_failed: "Account couldn't be determined",
  malformed_payload: "Meta sent an incomplete notification",
  missing_identifiers: "Meta sent no Page identifier",
  unsupported_event: "Not a lead notification",
  context_mismatch: "Notification named two different Pages",
};

export function reasonLabel(reason: string | null): string {
  if (!reason) return "—";
  return REASON_LABELS[reason] ?? reason.replace(/_/g, " ");
}

/** What a recoverable submission will do next, in plain words. */
export function recoveryHint(s: MetaSubmission): string {
  if (s.status === "dead_letter") return "Retries were exhausted. Replay it once the cause is fixed.";
  if (s.status === "quarantined" && TERMINAL_REASONS.includes(s.quarantine_reason ?? "")) return "Can't be processed. No action is possible.";
  if (s.status === "quarantined" && AUTOMATIC_REASONS.includes(s.quarantine_reason ?? ""))
    return "Recovers automatically once the Page is connected again. You can also replay it.";
  if (s.status === "quarantined" && s.quarantine_reason === "page_ownership_conflict") return "Blocked until Page ownership is resolved.";
  if (s.status === "quarantined") return "Fix the cause, then replay it.";
  if (s.status === "retrying" || s.status === "processing" || s.status === "pending") return "Being processed.";
  return "";
}

const AUTO_RESUME_CODES = ["lead_limit", "graph_request_limit", "token_unavailable", "page_not_connected", "incomplete_range", "max_attempts_exceeded"];
const AUTO_RESUME_CATEGORIES = ["temporary", "infrastructure", "configuration", "authentication"];

export interface SyncNote {
  tone: "info" | "warning" | "error" | "success";
  text: string;
}

/** Plain-language state of a sync run; never says "completed" for a partial run. */
export function syncNote(r: MetaSyncRun): SyncNote | null {
  const code = r.last_error?.code ?? null;
  const category = r.last_error?.category ?? null;
  const autoResume = (code !== null && AUTO_RESUME_CODES.includes(code)) || (category !== null && AUTO_RESUME_CATEGORIES.includes(category));
  switch (r.status) {
    case "queued":
      return { tone: "info", text: "Waiting to start. Syncs run in the background in small batches." };
    case "running":
      return { tone: "info", text: "Importing in the background. This page updates automatically." };
    case "completed":
      return { tone: "success", text: "The whole date range was synced." };
    case "cancelled":
      return { tone: "info", text: "Cancelled. Leads already imported stay in the CRM." };
    case "paused": {
      const why =
        code === "lead_limit" ? "It reached the per-run lead limit." :
        code === "graph_request_limit" ? "It reached the per-run Meta request limit." :
        code === "incomplete_range" ? "Part of the date range wasn't covered yet." :
        code === "token_unavailable" || category === "authentication" ? "The Page needs Meta to be reconnected." :
        "It was paused for safety.";
      return {
        tone: "warning",
        text: `More work remains and the sync can be resumed. ${why} ${autoResume ? "It usually resumes automatically within about 15 minutes, or you can resume it now." : "Resume it when ready."}`,
      };
    }
    case "failed":
      return autoResume
        ? { tone: "warning", text: "The sync stopped after repeated temporary errors. It usually resumes automatically, or you can resume it now." }
        : { tone: "error", text: "The sync stopped and needs attention (for example a missing permission). Fix the cause, then resume it." };
    default:
      return null;
  }
}

export const isActiveSync = (r: MetaSyncRun) => r.status === "queued" || r.status === "running";
export const isResumableSync = (r: MetaSyncRun) => r.status === "paused" || r.status === "failed";

// ── Dates ──────────────────────────────────────────────────────────────────

/** UX mirror of meta.sync.max_range_days (backend default 90; the backend enforces it). */
export const MAX_SYNC_RANGE_DAYS = 90;

/** Local calendar date as YYYY-MM-DD (what the backend expects for whole days). */
export function isoDay(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/**
 * Latest selectable end date: today. The backend reads a whole-day `to` as
 * that day's 23:59:59 and rejects an end in the future, so a range ending
 * today is sent as an exact "until now" time instead (see syncEndValue).
 */
export function latestSyncEndDay(now: Date = new Date()): string {
  return isoDay(now);
}

/**
 * Value sent as `to`. Past days stay whole days; today becomes "now" minus a
 * small margin, so a browser clock slightly ahead of the server is never
 * rejected as a future end. ISO-8601 UTC, which the backend accepts.
 */
export function syncEndValue(to: string, now: Date = new Date()): string {
  if (to !== isoDay(now)) return to;
  return new Date(now.getTime() - 2 * 60_000).toISOString().replace(/\.\d{3}Z$/, "Z");
}

/** Client-side check for UX only. Returns an error message or null. */
export function validateSyncRange(from: string, to: string, latestEnd: string = latestSyncEndDay()): string | null {
  const day = /^\d{4}-\d{2}-\d{2}$/;
  if (!day.test(from) || !day.test(to)) return "Choose both a start and an end date.";
  if (from > to) return "The start date must be on or before the end date.";
  if (to > latestEnd) return "The end date can be today at the latest.";
  const days = Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;
  if (days > MAX_SYNC_RANGE_DAYS) return `A sync can cover at most ${MAX_SYNC_RANGE_DAYS} days. Split a longer backfill into several syncs.`;
  return null;
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return "—";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString(undefined, { dateStyle: "medium" });
}
