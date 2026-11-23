"use client";

import { DuplicateStrategy, PreviewCounts } from "@/lib/leadImport";

interface Option {
  value: Extract<DuplicateStrategy, "skip" | "update">;
  title: string;
  description: string;
  effect: (counts: PreviewCounts) => string;
}

// Only skip/update are offered here — the backend also supports a "create
// as new despite the match" strategy, deliberately not exposed in this UI.
const OPTIONS: Option[] = [
  {
    value: "skip",
    title: "Skip duplicates",
    description: "Leave existing leads untouched. Rows matching an existing lead by phone or email are not imported.",
    effect: (counts) => `Nothing in your CRM changes for the ${counts.duplicate.toLocaleString()} duplicate row(s).`,
  },
  {
    value: "update",
    title: "Update duplicates",
    description: "Overwrite the matching existing lead's mapped fields with the values from the spreadsheet.",
    effect: (counts) => `${counts.duplicate.toLocaleString()} existing lead(s) will be updated with the new values.`,
  },
];

interface Props {
  value: DuplicateStrategy | null;
  onChange: (value: DuplicateStrategy) => void;
  counts: PreviewCounts;
}

export default function DuplicateStrategyPicker({ value, onChange, counts }: Props) {
  return (
    <div className="space-y-3">
      {counts.duplicate === 0 && (
        <p className="text-sm text-muted-text">No duplicates were found in this file — this choice won&apos;t affect anything, but is still required.</p>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        {OPTIONS.map((option) => {
          const isSelected = value === option.value;
          return (
            <button
              key={option.value}
              type="button"
              onClick={() => onChange(option.value)}
              className={`rounded-2xl border p-4 text-left transition-all ${
                isSelected
                  ? "border-primary bg-primary/10 ring-2 ring-primary/20"
                  : "border-border bg-card hover:border-primary/40"
              }`}
            >
              <div className="flex items-center gap-2">
                <span
                  className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2 ${
                    isSelected ? "border-primary bg-primary" : "border-border"
                  }`}
                >
                  {isSelected && <span className="h-1.5 w-1.5 rounded-full bg-primary-foreground" />}
                </span>
                <span className="text-sm font-semibold text-foreground">{option.title}</span>
              </div>
              <p className="mt-2 text-xs text-muted-text">{option.description}</p>
              {counts.duplicate > 0 && (
                <p className="mt-2 text-xs font-medium text-primary">{option.effect(counts)}</p>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
