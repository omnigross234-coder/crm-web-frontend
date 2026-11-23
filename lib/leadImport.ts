"use client";

import { api, ApiResponse } from "@/lib/api";

// ── Types — mirror the Laravel LeadImport resource exactly ──────────────

export type LeadImportStatus =
  | "uploaded"
  | "analyzing"
  | "mapping"
  | "validating"
  | "awaiting_confirmation"
  | "queued"
  | "processing"
  | "paused"
  | "failed"
  | "completed"
  | "cancelled";

export type DuplicateStrategy = "skip" | "update" | "create";

export interface LeadImportUser {
  id: number;
  name: string;
}

export interface LeadImport {
  id: string;
  client_id: number;
  user_id: number;
  status: LeadImportStatus;
  original_filename: string;
  size_bytes: number;
  detected_format: "csv" | "xlsx" | "xls" | null;
  header_map: string[] | null;
  mapping: Record<string, string> | null;
  duplicate_strategy: DuplicateStrategy | null;
  total_rows: number | null;
  valid_rows: number;
  invalid_rows: number;
  duplicate_rows: number;
  processed_rows: number;
  created_rows: number;
  updated_rows: number;
  skipped_rows: number;
  failed_rows: number;
  failure_code: string | null;
  failure_message: string | null;
  started_at: string | null;
  last_activity_at: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
  user?: LeadImportUser;
}

export interface LeadImportError {
  id: number;
  lead_import_id: string;
  row_index: number;
  field: string | null;
  original_value: string | null;
  normalized_value: string | null;
  error_code: string;
  message: string;
}

export interface Paginated<T> {
  data: T[];
  current_page: number;
  last_page: number;
  total: number;
  per_page: number;
}

export interface SuggestedMappingEntry {
  field: string | null;
  confidence: "high" | "low" | null;
}

export interface PreviewCounts {
  total: number | null;
  valid: number;
  invalid: number;
  duplicate: number;
}

export interface PreviewSampleRow {
  _row: number;
  [header: string]: string | number | null;
}

export interface PreviewResponse {
  import: LeadImport;
  headers: string[] | null;
  mapping: Record<string, string> | null;
  sample: PreviewSampleRow[];
  counts: PreviewCounts;
}

export interface MappingTemplate {
  id: number;
  name: string;
  mapping: Record<string, string>;
  created_at: string;
}

// Every importable target field the backend allowlist accepts, with a
// human label. Kept in sync manually with
// App\Services\LeadImport\ImportableLeadFields — there is no API endpoint
// that exposes the allowlist directly, so this list only ever *offers*
// choices; the backend independently re-validates and re-enforces every
// one of them regardless of what this list says.
export const IMPORTABLE_FIELDS: { key: string; label: string }[] = [
  { key: "name", label: "Name" },
  { key: "phone", label: "Phone" },
  { key: "email", label: "Email" },
  { key: "company", label: "Company" },
  { key: "address", label: "Address" },
  { key: "source", label: "Source" },
  { key: "status", label: "Status" },
  { key: "priority", label: "Priority" },
  { key: "remarks", label: "Remarks" },
  { key: "call_notes", label: "Call Notes" },
];

export const UNMAPPED_DEFAULTS: Record<string, string> = {
  status: "new",
  source: "other",
};

function withClient(path: string, clientId?: number | null): string {
  if (!clientId) return path;
  const separator = path.includes("?") ? "&" : "?";
  return `${path}${separator}client_id=${clientId}`;
}

// ── API ───────────────────────────────────────────────────────────────

export function listImports(page: number, clientId?: number | null) {
  return api.get<ApiResponse<Paginated<LeadImport>>>(
    withClient(`/lead-imports?page=${page}&per_page=15`, clientId)
  );
}

export function getImport(id: string, clientId?: number | null) {
  return api.get<ApiResponse<LeadImport>>(withClient(`/lead-imports/${id}`, clientId));
}

export function uploadImport(
  file: File,
  clientId: number | null | undefined,
  onProgress: (percent: number) => void,
  signal?: AbortSignal
) {
  const formData = new FormData();
  formData.append("file", file);
  if (clientId) formData.append("client_id", String(clientId));

  return api.upload<ApiResponse<{ import: LeadImport; suggested_mapping: Record<string, SuggestedMappingEntry> | null }>>(
    "/lead-imports",
    formData,
    onProgress,
    signal
  );
}

export function submitMapping(
  id: string,
  mapping: Record<string, string>,
  saveAs: string | null,
  clientId?: number | null
) {
  return api.post<ApiResponse<LeadImport>>(withClient(`/lead-imports/${id}/mapping`, clientId), {
    mapping,
    save_as: saveAs || undefined,
  });
}

export function getPreview(id: string, clientId?: number | null) {
  return api.get<ApiResponse<PreviewResponse>>(withClient(`/lead-imports/${id}/preview`, clientId));
}

export function confirmImport(id: string, strategy: DuplicateStrategy, clientId?: number | null) {
  return api.post<ApiResponse<LeadImport>>(withClient(`/lead-imports/${id}/confirm`, clientId), {
    duplicate_strategy: strategy,
  });
}

export function cancelImport(id: string, clientId?: number | null) {
  return api.post<ApiResponse<LeadImport>>(withClient(`/lead-imports/${id}/cancel`, clientId), {});
}

export function resumeImport(id: string, clientId?: number | null) {
  return api.post<ApiResponse<LeadImport>>(withClient(`/lead-imports/${id}/resume`, clientId), {});
}

export function getImportErrors(id: string, page: number, clientId?: number | null) {
  return api.get<ApiResponse<Paginated<LeadImportError>>>(
    withClient(`/lead-imports/${id}/errors?page=${page}&per_page=50`, clientId)
  );
}

export function downloadErrorReport(id: string, filename: string, clientId?: number | null) {
  return api.download(withClient(`/lead-imports/${id}/errors.csv`, clientId), filename);
}

export function listMappingTemplates(clientId?: number | null) {
  return api.get<ApiResponse<MappingTemplate[]>>(withClient("/lead-import-mappings", clientId));
}

export function deleteMappingTemplate(id: number, clientId?: number | null) {
  return api.delete<ApiResponse<null>>(withClient(`/lead-import-mappings/${id}`, clientId));
}

// ── Shared display helpers ───────────────────────────────────────────

export const STATUS_LABELS: Record<LeadImportStatus, string> = {
  uploaded: "Uploaded",
  analyzing: "Analyzing file",
  mapping: "Awaiting column mapping",
  validating: "Validating rows",
  awaiting_confirmation: "Ready to import",
  queued: "Queued",
  processing: "Importing",
  paused: "Paused",
  failed: "Failed",
  completed: "Completed",
  cancelled: "Cancelled",
};

export const ACTIVE_STATUSES: LeadImportStatus[] = [
  "analyzing",
  "validating",
  "queued",
  "processing",
];

export const TERMINAL_STATUSES: LeadImportStatus[] = ["completed", "cancelled", "failed"];

export function statusBadgeClass(status: LeadImportStatus): string {
  if (status === "completed") return "bg-green-100 text-green-700 border border-green-200";
  if (status === "failed") return "bg-red-100 text-red-700 border border-red-200";
  if (status === "cancelled") return "bg-gray-200 text-gray-600 border border-gray-300";
  if (ACTIVE_STATUSES.includes(status)) return "bg-blue-100 text-blue-700 border border-blue-200";
  return "bg-yellow-100 text-yellow-700 border border-yellow-200";
}
