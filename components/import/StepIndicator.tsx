"use client";

import { LeadImportStatus } from "@/lib/leadImport";

type StepKey = "upload" | "map" | "validate" | "confirm" | "import" | "results";

const STEPS: { key: StepKey; label: string }[] = [
  { key: "upload", label: "Upload" },
  { key: "map", label: "Map Columns" },
  { key: "validate", label: "Validate" },
  { key: "confirm", label: "Preview & Confirm" },
  { key: "import", label: "Import" },
  { key: "results", label: "Results" },
];

function stepForStatus(status: LeadImportStatus): StepKey {
  switch (status) {
    case "uploaded":
    case "analyzing":
      return "upload";
    case "mapping":
      return "map";
    case "validating":
      return "validate";
    case "awaiting_confirmation":
      return "confirm";
    case "queued":
    case "processing":
    case "paused":
      return "import";
    case "completed":
    case "cancelled":
    case "failed":
      return "results";
    default:
      return "upload";
  }
}

export default function StepIndicator({ status }: { status: LeadImportStatus }) {
  const current = stepForStatus(status);
  const currentIndex = STEPS.findIndex((s) => s.key === current);

  return (
    <ol className="mb-6 flex flex-wrap items-center gap-y-3 text-xs font-medium">
      {STEPS.map((step, index) => {
        const isDone = index < currentIndex;
        const isCurrent = index === currentIndex;
        return (
          <li key={step.key} className="flex items-center">
            {index > 0 && (
              <span
                className={`mx-2 h-px w-6 sm:w-10 ${isDone || isCurrent ? "bg-primary" : "bg-border"}`}
                aria-hidden="true"
              />
            )}
            <div className="flex items-center gap-2">
              <span
                className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                  isDone
                    ? "bg-primary text-primary-foreground"
                    : isCurrent
                      ? "border-2 border-primary text-primary"
                      : "border border-border text-muted-text"
                }`}
              >
                {isDone ? "✓" : index + 1}
              </span>
              <span className={isCurrent ? "font-semibold text-foreground" : "text-muted-text"}>
                {step.label}
              </span>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
