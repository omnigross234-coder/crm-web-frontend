"use client";

interface ToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: string;
  disabled?: boolean;
}

/**
 * Shared on/off switch, styled consistently wherever a boolean toggle is
 * needed (UX-WEB-025) — extracted from the pattern already used on SMS
 * Settings so the same control looks and behaves the same everywhere.
 */
export default function Toggle({ checked, onChange, label, disabled }: ToggleProps) {
  return (
    <label className={`inline-flex items-center gap-2 ${disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer"}`}>
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        aria-label={label}
        className="h-5 w-9 cursor-pointer appearance-none rounded-full bg-gray-200 p-0.5 transition-colors checked:bg-blue-600 after:block after:h-4 after:w-4 after:rounded-full after:bg-white after:shadow-sm after:transition-transform checked:after:translate-x-4 disabled:cursor-not-allowed"
      />
      {label && <span className="text-sm text-gray-700">{label}</span>}
    </label>
  );
}
