"use client";

import { LeadImportError } from "@/lib/leadImport";

// Mirrors LeadImportController::suggestedFix() — the JSON /errors endpoint
// doesn't include a suggested-fix column (only the CSV export computes it
// server-side), so the same small, static mapping is reproduced here for
// the on-screen table specifically.
function suggestedFix(field: string | null): string {
  switch (field) {
    case "phone":
      return "Enter a valid 10-digit phone number.";
    case "email":
      return "Enter a valid email address, or leave it blank.";
    case "name":
      return "Use letters, spaces, apostrophes, hyphens, and periods only.";
    default:
      return "Review and correct this value.";
  }
}

interface Props {
  errors: LeadImportError[];
  page: number;
  lastPage: number;
  onPageChange: (page: number) => void;
  loading?: boolean;
}

export default function RowErrorsTable({ errors, page, lastPage, onPageChange, loading }: Props) {
  if (!loading && errors.length === 0) {
    return <p className="py-8 text-center text-sm text-muted-text">No row-level errors.</p>;
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-card">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="border-b border-border bg-input/50">
            <tr>
              <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-text">Row</th>
              <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-text">Field</th>
              <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-text">Original Value</th>
              <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-text">Error</th>
              <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-text">Suggested Fix</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {loading ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-muted-text">
                  <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                </td>
              </tr>
            ) : (
              errors.map((error) => (
                <tr key={error.id}>
                  <td className="px-4 py-3 font-mono text-xs text-foreground">{error.row_index}</td>
                  <td className="px-4 py-3 capitalize text-foreground">{error.field ?? "—"}</td>
                  <td className="max-w-[220px] truncate px-4 py-3 text-muted-text" title={error.original_value ?? ""}>
                    {error.original_value || <span className="italic">empty</span>}
                  </td>
                  <td className="px-4 py-3 text-red-600 dark:text-red-400">{error.message}</td>
                  <td className="px-4 py-3 text-muted-text">{suggestedFix(error.field)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {lastPage > 1 && (
        <div className="flex items-center justify-between border-t border-border px-4 py-3 text-xs">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => onPageChange(page - 1)}
            className="rounded-lg border border-border px-3 py-1.5 font-semibold text-foreground disabled:opacity-40"
          >
            Previous
          </button>
          <span className="text-muted-text">
            Page {page} of {lastPage}
          </span>
          <button
            type="button"
            disabled={page >= lastPage}
            onClick={() => onPageChange(page + 1)}
            className="rounded-lg border border-border px-3 py-1.5 font-semibold text-foreground disabled:opacity-40"
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}
