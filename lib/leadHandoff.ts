"use client";

import { useEffect, useState } from "react";
import { api, ApiError, ApiResponse, Lead } from "./api";

/**
 * Lead handoff (sales forward + leave cover) — web client helpers.
 *
 * The backend feature sits behind LEAD_HANDOFF_ENABLED. While it is off,
 * every handoff endpoint answers 404 and GET /leads/{id} has no `meta`, so
 * this web build can ship before the flag is turned on: everything new stays
 * hidden until GET /users/assignable succeeds.
 */

export type HandoffReason = "forward" | "leave_cover" | "admin_reassign" | "return";

export interface AssignableUser {
  id: number;
  name: string;
  role: string;
}

export interface HandoffPerson {
  id: number;
  name: string;
}

export interface HandoffEntry {
  id: number;
  reason: HandoffReason;
  note: string | null;
  from_user: HandoffPerson | null;
  to_user: HandoffPerson | null;
  assigned_by: HandoffPerson | null;
  created_at: string | null;
}

export interface LeadHandoffMeta {
  access: "full" | "handed_off";
  can_edit: boolean;
  handoffs?: HandoffEntry[];
}

/** GET /leads/{id} response; `meta` only exists while the feature is on. */
export type LeadDetailResponse = Omit<ApiResponse<Lead>, "meta"> & { meta?: LeadHandoffMeta };

export interface HandoverPreviewLead {
  id: number;
  name: string;
  phone: string | null;
  company: string | null;
  status: string;
  priority: string | null;
  followups: { id: number; note: string; next_followup_date: string | null; next_followup_datetime: string | null }[];
}

export interface HandoverCandidate extends AssignableUser {
  due_count: number;
}

export interface HandoverPreview {
  date: string;
  include_overdue: boolean;
  from_user: HandoffPerson;
  total: number;
  max: number;
  truncated: boolean;
  leads: HandoverPreviewLead[];
  candidates: HandoverCandidate[];
}

export interface BulkAssignResult {
  moved_count: number;
  moved_ids: number[];
  skipped_ids: number[];
}

export interface LeaveCoverReceivedRow {
  lead: Pick<Lead, "id" | "name" | "phone" | "company" | "status"> & { priority?: string | null };
  original_owner: HandoffPerson | null;
  handed_over_at: string | null;
  note: string | null;
}

export interface LeaveCoverReceived {
  holder: HandoffPerson;
  leads: LeaveCoverReceivedRow[];
}

export const HANDOFF_REASON_LABELS: Record<HandoffReason, string> = {
  forward: "Forwarded",
  leave_cover: "Leave cover",
  admin_reassign: "Reassigned by admin",
  return: "Returned",
};

export const ROLE_LABELS: Record<string, string> = {
  sales: "Sales",
  sales_employee: "Sales",
  sales_manager: "Sales manager",
  admin: "Admin",
  client_admin: "Admin",
};

/**
 * Whether the handoff feature is on for the signed-in user, plus the people
 * a lead can be handed to. `enabled` is null while loading. A 404 (flag off)
 * or 403 (role outside the feature, e.g. super_admin) both mean "off".
 */
export function useLeadHandoff(active = true) {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [users, setUsers] = useState<AssignableUser[]>([]);

  useEffect(() => {
    if (!active) return;
    let cancelled = false;

    api
      .get<ApiResponse<AssignableUser[]>>("/users/assignable")
      .then((res) => {
        if (cancelled) return;
        setUsers(Array.isArray(res.data) ? res.data : []);
        setEnabled(true);
      })
      .catch((err) => {
        if (cancelled) return;
        // Any failure keeps the feature hidden; only 404/403 are expected.
        if (!(err instanceof ApiError) || ![403, 404].includes(err.status)) {
          console.warn("Lead handoff availability check failed", err);
        }
        setEnabled(false);
      });

    return () => {
      cancelled = true;
    };
  }, [active]);

  return { enabled, users };
}

export function formatHandoffDate(value: string | null | undefined): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
}

/** yyyy-mm-dd in the browser's local time zone (not UTC). */
export function localDateString(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${mm}-${dd}`;
}
