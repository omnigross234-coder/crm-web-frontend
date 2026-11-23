import { API_BASE_URL, BASE_PATH } from "./constants";

function getToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem("crm_token");
}

function getErrorMessage(json: unknown, fallback: string) {
  if (!json || typeof json !== "object") return fallback;

  const body = json as { message?: unknown; data?: unknown };

  if (body.data && typeof body.data === "object") {
    const errors = Object.values(body.data as Record<string, unknown>);
    const first = errors[0];
    if (Array.isArray(first) && typeof first[0] === "string") return first[0];
    if (typeof first === "string") return first;
  }

  return typeof body.message === "string" ? body.message : fallback;
}

async function parseResponseBody(res: Response): Promise<unknown> {
  const text = await res.text();
  if (!text) return null;

  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

async function request<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json",
    ...(options.headers as Record<string, string>),
  };
  if (token) headers["Authorization"] = `Bearer ${token}`;

  const res = await fetch(`${API_BASE_URL}${path}`, { ...options, headers });
  const body = await parseResponseBody(res);

  if (!res.ok) {
    // WEB-F07: a revoked/expired token used to surface as whatever ad hoc
    // error each individual page happened to show, with no logout or
    // redirect - the user was left on a broken page indefinitely. Login
    // itself intentionally returns 401 for a wrong password, which must
    // NOT trigger this (that's a normal, on-page form error, not a stale
    // session), so it's excluded here.
    if (res.status === 401 && path !== "/auth/login" && path !== "/auth/web/login" && typeof window !== "undefined") {
      localStorage.removeItem("crm_token");
      if (!window.location.pathname.startsWith(`${BASE_PATH}/login`)) {
        window.location.href = `${BASE_PATH}/login/`;
      }
    }

    const statusText = res.statusText ? ` ${res.statusText}` : "";
    const fallback =
      typeof body === "string" && body.trim()
        ? body
        : `Request failed: ${res.status}${statusText}`;

    throw new ApiError(getErrorMessage(body, fallback), res.status, body);
  }
  return body as T;
}

/**
 * Meta Phase 9: a failed request that keeps its HTTP status and the
 * backend's stable error `code` (e.g. 409 `in_progress`), so a page can
 * branch on them instead of parsing message text. It is still an Error
 * with exactly the same message as before, so every existing
 * `err instanceof Error ? err.message : …` call site is unaffected.
 */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string | null;
  /** The body's own `message` (getErrorMessage may prefer a validation detail). */
  readonly serverMessage: string | null;

  constructor(message: string, status: number, body: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    const parsed = body && typeof body === "object" ? (body as { code?: unknown; message?: unknown }) : {};
    this.code = typeof parsed.code === "string" ? parsed.code : null;
    this.serverMessage = typeof parsed.message === "string" ? parsed.message : null;
  }
}

/**
 * Multipart upload with progress — fetch() has no upload-progress event, so
 * this is XHR-based, everything else about it (auth header, error body
 * parsing) matches request() above. onProgress fires 0-100 as the browser
 * sends bytes, not as the server processes them.
 */
function apiUpload<T>(
  path: string,
  formData: FormData,
  onProgress?: (percent: number) => void,
  signal?: AbortSignal
): Promise<T> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${API_BASE_URL}${path}`);

    const token = getToken();
    if (token) xhr.setRequestHeader("Authorization", `Bearer ${token}`);
    xhr.setRequestHeader("Accept", "application/json");

    if (onProgress) {
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable) {
          onProgress(Math.round((event.loaded / event.total) * 100));
        }
      };
    }

    if (signal) {
      if (signal.aborted) {
        xhr.abort();
      } else {
        signal.addEventListener("abort", () => xhr.abort());
      }
    }

    xhr.onload = () => {
      let body: unknown = null;
      try {
        body = xhr.responseText ? JSON.parse(xhr.responseText) : null;
      } catch {
        body = xhr.responseText;
      }

      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(body as T);
      } else {
        reject(new Error(getErrorMessage(body, `Upload failed: ${xhr.status}`)));
      }
    };
    xhr.onerror = () => reject(new Error("A network error interrupted the upload."));
    xhr.onabort = () => reject(new Error("Upload cancelled."));

    xhr.send(formData);
  });
}

/**
 * Streams a file download (e.g. an error report CSV) using the same bearer
 * token as every other request — same pattern already used inline for lead
 * export, pulled out here so more than one page can share it.
 */
async function apiDownload(path: string, filename: string): Promise<void> {
  const token = getToken();
  const res = await fetch(`${API_BASE_URL}${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });

  if (!res.ok) {
    const body = await parseResponseBody(res);
    throw new Error(getErrorMessage(body, `Download failed: ${res.status}`));
  }

  const blob = await res.blob();
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.URL.revokeObjectURL(url);
}

export const api = {
  get: <T>(path: string) => request<T>(path, { cache: "no-store" }),
  post: <T>(path: string, body: unknown) =>
    request<T>(path, { method: "POST", body: JSON.stringify(body) }),
  put: <T>(path: string, body: unknown) =>
    request<T>(path, { method: "PUT", body: JSON.stringify(body) }),
  patch: <T>(path: string, body: unknown) =>
    request<T>(path, { method: "PATCH", body: JSON.stringify(body) }),
  delete: <T>(path: string) => request<T>(path, { method: "DELETE" }),
  upload: apiUpload,
  download: apiDownload,
};

// ── Types ──────────────────────────────────────────────────────────────────

export interface User {
  id: number;
  name: string;
  email: string;
  role: "super_admin" | "client_admin" | "admin" | "sales";
  client_id?: number | null;
  phone: string | null;         
  status: "active" | "inactive";
}

export interface Client {
  id: number;
  name: string;
  slug: string;
  status: "active" | "suspended";
  users_count: number;
  leads_count: number;
  users?: User[];
}

export interface Lead {
  [key: string]: unknown;
  id: number;
  name: string;
  email: string | null;
  phone: string | null;
  company: string | null;
  source: string | null;
  priority?: string | null;
  status: "new" | "interested" | "followup" | "demo" | "converted" | "closed" | "not_interested";
  notes: string | null;
  remarks?: string | null;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  country?: string | null;
  pin_code?: string | null;
  referral_name?: string | null;
  industry_type?: string | null;
  business_type?: string | null;
  product_service_interested_in?: string | null;
  budget?: string | null;
  documents?: string | null;
  annual_turnover?: string | null;
  gst_number?: string | null;
  requirement?: string | null;
  next_followup_datetime?: string | null;
  call_notes: string | null;
  assigned_to: User | null;
  call_count?: number;
  calls_count?: number;
  call_logs_count?: number;
  created_at: string;
  updated_at: string;
}

export interface Followup {
  id: number;
  lead_id: number;
  note: string;
  status: string;
  next_followup_datetime: string | null;
  created_at: string;
}

export interface DashboardStats {
  total_leads: number;
  new_leads: number;
  followup_leads: number;
  converted: number;
  followups_today: number;
  recent_leads: Lead[];
}

export interface PaginatedLeads {
  data: Lead[];
  current_page: number;
  last_page: number;
  total: number;
  per_page: number;
}

export interface ApiResponse<T> {
  success: boolean;
  message: string;
  data: T;
  meta?: {
    total_count?: number;
    user_counts?: Record<string, number>;
  };
}
export interface CallLog {
  id: number;
  lead_id: number;
  user_id: number;
  called_at: string;
  duration_seconds: number;
  is_connected: boolean;
  direction: "incoming" | "outgoing";
  status: "calling" | "completed" | "not_connected" | "missed";
  lead: { id: number; name: string } | null;
  user: { id: number; name: string } | null;
}

export interface ExecutiveSummary {
  user_id: number;
  user_name: string;
  total_seconds: number;
  call_count: number;
  incoming_seconds: number;
  incoming_count: number;
  outgoing_seconds: number;
  outgoing_count: number;
}

export interface CallReportResponse {
  summary: ExecutiveSummary[];
  logs: CallLog[];
}

// Phase 2 Foundation: Super Admin audit-log reader (GET /audit-logs).
export interface AuditLogEntry {
  id: number;
  action: string;
  module: string;
  subject_type: string | null;
  subject_id: number | null;
  description: string | null;
  meta: Record<string, unknown> | null;
  ip_address: string | null;
  actor: { id: number; name: string; email: string } | null;
  client: { id: number; name: string } | null;
  created_at: string;
}

export interface AuditLogListResponse {
  success: boolean;
  data: AuditLogEntry[];
  meta: {
    current_page: number;
    per_page: number;
    total: number;
    last_page: number;
  };
}

// Phase 3 (Platform Command Center): GET /dashboard/platform.
export type DashboardRangePreset =
  | "today" | "yesterday" | "7d" | "30d" | "90d"
  | "this_month" | "previous_month" | "custom";

export interface CountPoint { date: string; count: number }
export interface LabeledCount { status: string; count: number }
export interface TenantCount { client_id: number; client_name: string; count: number }
export interface TenantActivityAt { client_id: number; client_name: string; last_activity_at: string }
export interface TenantRef { client_id: number; client_name: string }

export interface PlatformDashboardData {
  range: {
    preset: DashboardRangePreset;
    label: string;
    from: string;
    to: string;
    previous_from: string;
    previous_to: string;
  };
  platform_overview: {
    total_clients: number;
    active_clients: number;
    suspended_clients: number;
    trial_clients: number;
    total_users: number;
    active_users: number;
    total_leads: number;
    leads_in_period: number;
    leads_in_previous_period: number;
    calls_in_period: number;
    calls_in_previous_period: number;
    followups_in_period: number;
    followups_in_previous_period: number;
  };
  subscription_overview: {
    active_subscriptions: number;
    trial_subscriptions: number;
    status_distribution: LabeledCount[];
    plan_distribution: { plan_id: number | null; plan_name: string; count: number }[];
    expiring_subscriptions_30d: number;
    expiring_trials_7d: number;
    revenue: {
      currency: string;
      amount_in_period: number;
      amount_in_previous_period: number;
      note: string;
    };
  };
  lead_activity: {
    trend: CountPoint[];
    status_distribution: LabeledCount[];
    top_tenants: TenantCount[];
    conversion_rate: number | null;
  };
  call_followup_activity: {
    call_trend: CountPoint[];
    call_outcome_distribution: LabeledCount[];
    followups_created_in_period: number;
    followups_overdue: number;
  };
  tenant_activity: {
    most_active: TenantCount[];
    recently_active: TenantActivityAt[];
    inactive_in_period: TenantRef[];
  };
  unavailable_metrics: { metric: string; reason: string }[];
}

export interface BackupEntry { name: string; size: number; modified: string }

// Phase 4 (Billing, Plans & Subscription Control Center).
export interface PlanRecord {
  id: number;
  name: string;
  slug: string;
  price: string | number;
  billing_cycle: "monthly" | "yearly";
  seat_limit: number | null;
  features: Record<string, boolean> | string[] | null;
  status: "active" | "inactive";
  active_subscriptions_count?: number;
  trial_subscriptions_count?: number;
  cancelled_subscriptions_count?: number;
  total_subscriptions_count?: number;
}

export interface SubscriptionListRow {
  id: number;
  client: { id: number; name: string } | null;
  plan: { id: number; name: string; price: number; billing_cycle: string } | null;
  status: "trial" | "trial_expired" | "active" | "expired" | "suspended" | "cancelled";
  trial_ends_at: string | null;
  current_period_start: string | null;
  current_period_end: string | null;
  cancelled_at: string | null;
  latest_payment_status: string | null;
  created_at: string;
}

export interface SubscriptionDetail {
  id: number;
  client: { id: number; name: string; status: string } | null;
  plan: PlanRecord | null;
  status: string;
  trial_ends_at: string | null;
  current_period_start: string | null;
  current_period_end: string | null;
  cancelled_at: string | null;
  created_at: string;
  payments: {
    id: number; gateway: string; gateway_ref: string; amount: string | number;
    status: string; paid_at: string | null; invoice_id: number | null; created_at: string;
  }[];
  invoices: {
    id: number; invoice_number: string; amount: string | number; gst_amount: string | number;
    total_amount: string | number; status: string; issued_at: string;
  }[];
  audit_history: { action: string; description: string | null; actor: string; created_at: string }[];
}

export interface PaymentListRow {
  id: number;
  client: { id: number; name: string } | null;
  subscription_id: number | null;
  gateway: string;
  gateway_ref: string;
  amount: number;
  currency: string;
  status: "pending" | "success" | "failed";
  paid_at: string | null;
  created_at: string;
}

export interface InvoiceListRow {
  id: number;
  invoice_number: string;
  client: { id: number; name: string } | null;
  amount: number;
  gst_amount: number;
  total_amount: number;
  status: string;
  issued_at: string;
  due_at: string | null;
}

export interface PaginatedResponse<T> {
  success: boolean;
  data: T[];
  meta: { current_page: number; per_page: number; total: number; last_page: number };
}

// Phase 5 (Client / Tenant Management Control Center).
export interface TenantSubscriptionSummary {
  status: string;
  trial_ends_at: string | null;
  current_period_end: string | null;
  plan: { id: number; name: string; price: string | number; billing_cycle: string } | null;
}

export interface TenantListRow {
  id: number;
  name: string;
  slug: string;
  status: "active" | "suspended";
  created_at: string;
  users_count: number;
  leads_count: number;
  latest_lead_at: string | null;
  admin: { name: string; email: string } | null;
  subscription: TenantSubscriptionSummary | null;
}

export interface TenantDetail {
  client: TenantListRow;
  admin: { id: number; name: string; email: string } | null;
  users: {
    total: number;
    active: number;
    inactive: number;
    by_role: Record<string, number>;
  };
  crm: {
    leads_count: number;
    recent_leads: { id: number; name: string; status: string; source: string; created_at: string }[];
    calls_last_30d: number;
    followups_last_30d: number;
  };
  billing: {
    active_subscription: {
      id: number;
      status: string;
      trial_ends_at: string | null;
      current_period_end: string | null;
      plan: { id: number; name: string; price: string | number; billing_cycle: string } | null;
    } | null;
    latest_subscription: {
      id: number;
      status: string;
      current_period_end: string | null;
      plan: { id: number; name: string } | null;
    } | null;
    recent_payments: {
      id: number;
      subscription_id: number;
      gateway: string;
      amount: string | number;
      status: string;
      paid_at: string | null;
      created_at: string;
    }[];
  };
  operations: {
    per_tenant_backups_supported: boolean;
  };
}

export interface BillingDashboardData {
  range: {
    preset: DashboardRangePreset;
    label: string;
    from: string;
    to: string;
    previous_from: string;
    previous_to: string;
  };
  overview: {
    active_subscriptions: number;
    trial_subscriptions: number;
    cancelled_subscriptions: number;
    expired_subscriptions: number;
    suspended_subscriptions: number;
    subscriptions_by_plan: {
      plan_id: number; plan_name: string; price: number; billing_cycle: string;
      active_count: number; trial_count: number; total_count: number;
    }[];
    expiring_subscriptions_30d: number;
    expiring_trials_7d: number;
  };
  period: {
    successful_payments_count: number;
    successful_payments_amount: number;
    failed_payments_count: number;
    failed_payments_amount: number;
    pending_payments_count: number;
    payment_volume_count: number;
    recently_renewed_count: number;
    revenue: { currency: string; amount_in_period: number; amount_in_previous_period: number };
    revenue_trend: { date: string; amount: number; count: number }[];
    payment_trend: { date: string; successful: number; failed: number }[];
  };
  recent_billing_activity: {
    action: string; description: string | null; actor: string; client_name: string | null; created_at: string;
  }[];
  unavailable_metrics: { metric: string; reason: string }[];
}

// Phase 6 (Super Admin User Management Control Center).
export type PlatformRole = "super_admin" | "client_admin" | "admin" | "sales" | "sales_employee" | "sales_manager";

export interface PlatformUserListRow {
  id: number;
  name: string;
  email: string;
  phone: string | null;
  role: PlatformRole;
  status: "active" | "inactive";
  client_id: number | null;
  client: { id: number; name: string; status: string } | null;
  created_at: string;
  updated_at: string;
}

export type PlatformUserDetail = PlatformUserListRow;

// Super Admin Security Center (Phase 2 frontend, backed by the Phase 1
// backend: GET /admin/security-center/overview and .../auth-events).
// Every field here mirrors the backend contract exactly — nothing here
// is a score, a percentage, or an inferred risk level; see
// OGCLIENT-SUPERADMIN-SECURITY-CENTER-PHASE1-REPORT.md for the backend
// side of this contract.
export type AuthEventType =
  | "login_success"
  | "login_failed"
  | "logout"
  | "password_reset_requested"
  | "password_reset_succeeded"
  | "password_reset_failed";

export type AuthEventResult = "success" | "failure";

export interface SecurityRateLimitStatus {
  enabled: boolean;
  max_attempts: number;
  decay_minutes: number;
}

export interface SecurityOverviewData {
  period: { from: string; to: string };
  authentication: {
    login_success_count: number;
    login_failed_count: number;
    logout_count: number;
    password_reset_requested_count: number;
    password_reset_succeeded_count: number;
    password_reset_failed_count: number;
  };
  sessions: { active_count: number };
  audit_activity: { recent_count: number };
  backups: {
    latest: { status: string; created_at: string; triggered_via: string | null } | null;
  };
  rate_limiting: {
    login: SecurityRateLimitStatus;
    password_reset_request: SecurityRateLimitStatus;
    password_reset_attempt: SecurityRateLimitStatus;
    trial_signup: SecurityRateLimitStatus;
  };
  security_headers: {
    x_content_type_options: boolean;
    x_frame_options: boolean;
    referrer_policy: boolean;
    permissions_policy: boolean;
    strict_transport_security: string;
  };
  health: { up: boolean; database: boolean };
}

export interface SecurityAuthEvent {
  id: number;
  event: AuthEventType;
  result: AuthEventResult;
  failure_reason: string | null;
  login_identifier: string | null;
  ip_address: string | null;
  user: { id: number; name: string; email: string } | null;
  client: { id: number; name: string } | null;
  created_at: string;
}

export interface SecurityAuthEventListResponse {
  success: boolean;
  data: SecurityAuthEvent[];
  meta: { current_page: number; per_page: number; total: number; last_page: number };
}

// Reused from Security Workstream D (per-user session visibility) — the
// Security Center's own "your active sessions" panel calls this for the
// signed-in Super Admin's own account rather than any new endpoint.
export interface SecuritySession {
  id: number;
  name: string;
  created_at: string;
  last_used_at: string | null;
  expires_at: string | null;
  status: "active" | "expired";
  is_current: boolean;
}

export interface SecuritySessionListResponse {
  success: boolean;
  data: SecuritySession[];
}
