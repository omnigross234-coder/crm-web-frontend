"use client";

import { IMPORTABLE_FIELDS, SuggestedMappingEntry, UNMAPPED_DEFAULTS } from "@/lib/leadImport";

interface Props {
  headers: string[];
  suggested: Record<string, SuggestedMappingEntry> | null;
  mapping: Record<string, string | null>;
  onChange: (header: string, field: string | null) => void;
}

/**
 * Only ever offers IMPORTABLE_FIELDS as targets — the same allowlist the
 * backend independently re-validates and re-enforces. There is no way to
 * select id/client_id/created_by/assigned_to here at all, not just a UI
 * restriction the backend happens to also check.
 */
export default function MappingTable({ headers, suggested, mapping, onChange }: Props) {
  const usedFields = new Set(Object.values(mapping).filter((v): v is string => !!v));

  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-card">
      <table className="w-full text-sm">
        <thead className="border-b border-border bg-input/50">
          <tr>
            <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-text">
              Spreadsheet Column
            </th>
            <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-text">
              Maps To
            </th>
            <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-text">
              Status
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {headers.map((header) => {
            const value = mapping[header] ?? "";
            const isMapped = !!value;
            const suggestion = suggested?.[header];
            return (
              <tr key={header} className={isMapped ? undefined : "bg-yellow-50 dark:bg-yellow-500/5"}>
                <td className="px-4 py-3 font-medium text-foreground">{header}</td>
                <td className="px-4 py-3">
                  <select
                    value={value}
                    onChange={(e) => onChange(header, e.target.value || null)}
                    className="w-full max-w-xs rounded-lg border border-border bg-input px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                  >
                    <option value="">— Ignore this column —</option>
                    {IMPORTABLE_FIELDS.map((field) => (
                      <option
                        key={field.key}
                        value={field.key}
                        disabled={usedFields.has(field.key) && value !== field.key}
                      >
                        {field.label}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="px-4 py-3">
                  {isMapped ? (
                    suggestion?.field === value ? (
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-green-100 px-2.5 py-1 text-xs font-semibold text-green-700 dark:bg-green-500/15 dark:text-green-400">
                        Auto-suggested
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-100 px-2.5 py-1 text-xs font-semibold text-blue-700 dark:bg-blue-500/15 dark:text-blue-400">
                        Manually mapped
                      </span>
                    )
                  ) : (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-yellow-100 px-2.5 py-1 text-xs font-semibold text-yellow-800 dark:bg-yellow-500/15 dark:text-yellow-400">
                      Unmapped — will be ignored
                    </span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <div className="border-t border-border bg-input/30 px-4 py-3">
        <p className="text-xs text-muted-text">
          <span className="font-semibold text-foreground">Defaults for unmapped required fields:</span> if no
          column is mapped to <strong>Status</strong>, every imported lead gets{" "}
          <code className="rounded bg-input px-1.5 py-0.5 font-mono">{UNMAPPED_DEFAULTS.status}</code>. If no
          column is mapped to <strong>Source</strong>, every imported lead gets{" "}
          <code className="rounded bg-input px-1.5 py-0.5 font-mono">{UNMAPPED_DEFAULTS.source}</code>.
        </p>
      </div>
    </div>
  );
}
