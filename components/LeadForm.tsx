"use client";
import { useEffect, useRef, useState, FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Lead, api, ApiResponse } from "@/lib/api";
import {
  DEFAULT_LEAD_FIELD_SETTINGS,
  LeadExtraFieldKey,
  fetchLeadFieldSettings,
} from "@/lib/leadFieldConfig";
import ConfirmDialog from "@/components/ConfirmDialog";

const STATUSES = ["new", "interested", "followup", "demo", "converted", "closed", "not_interested"];

const STATUS_LABELS: Record<string, string> = {
  new: "New",
  interested: "Interested",
  followup: "Follow-up",
  demo: "Demo",
  converted: "Converted",
  closed: "Closed",
  not_interested: "Not Interested",
};
const SOURCES = ["", "website", "referral", "cold_call", "social", "other"];
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// Mirrors the backend LeadRules name rule: letters of any script plus combining
// marks (Indic vowel signs are \p{M}), not starting with a mark, max 3 marks in a row.
const NAME_PATTERN = /^(?!\p{M})(?![\s\S]*\p{M}{4})[\p{L}\p{M}\s.'-]+$/u;

const inputClass =
  "w-full rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm text-gray-900 shadow-sm transition-all duration-200 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20";
const inputErrorClass =
  "w-full rounded-xl border border-red-400 bg-white px-4 py-3 text-sm text-gray-900 shadow-sm transition-all duration-200 focus:border-red-500 focus:outline-none focus:ring-2 focus:ring-red-500/20";
const labelClass = "block text-xs font-bold uppercase tracking-wider text-gray-500 mb-1.5";
const sectionTitleClass = "text-sm font-bold uppercase tracking-wide text-blue-700";

interface Props {
  initial?: Partial<Lead>;
  leadId?: number;
}

type LeadFormState = Record<string, string>;

export default function LeadForm({ initial, leadId }: Props) {
  const router = useRouter();
  const [fieldSettings, setFieldSettings] = useState(DEFAULT_LEAD_FIELD_SETTINGS);
  const [form, setForm] = useState<LeadFormState>({
    name: initial?.name ?? "",
    email: initial?.email ?? "",
    phone: initial?.phone ?? "",
    company: initial?.company ?? "",
    source: initial?.source ?? "",
    status: initial?.status ?? "new",
    notes: initial?.notes ?? "",
    address: initial?.address ?? "",
    city: initial?.city ?? "",
    state: initial?.state ?? "",
    country: initial?.country ?? "",
    pin_code: initial?.pin_code ?? "",
    referral_name: initial?.referral_name ?? "",
    industry_type: initial?.industry_type ?? "",
    business_type: initial?.business_type ?? "",
    product_service_interested_in: initial?.product_service_interested_in ?? "",
    budget: initial?.budget ?? "",
    documents: initial?.documents ?? "",
    annual_turnover: initial?.annual_turnover ?? "",
    gst_number: initial?.gst_number ?? "",
    requirement: initial?.requirement ?? "",
  });
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [confirmingLeave, setConfirmingLeave] = useState(false);
  const initialSnapshotRef = useRef<LeadFormState | null>(null);

  useEffect(() => {
    fetchLeadFieldSettings().then((settings) => {
      setFieldSettings(settings);
      setForm((prev) => {
        const initialRecord = initial as Record<string, unknown> | undefined;
        const next = { ...prev };
        for (const setting of settings) {
          if (next[setting.key] === undefined) {
            const value = initialRecord?.[setting.key];
            next[setting.key] = typeof value === "string" ? value : "";
          }
        }
        // Baseline for the unsaved-changes check (UX-WEB-026) — captured
        // once the dynamic custom fields are merged in, so their initial
        // (usually empty) values don't themselves count as "changes".
        initialSnapshotRef.current = next;
        return next;
      });
    });
  }, [initial]);

  const isDirty = initialSnapshotRef.current
    ? Object.keys(form).some((key) => form[key] !== initialSnapshotRef.current?.[key])
    : false;

  // Warn on refresh/tab-close with unsaved changes, matching the in-app
  // Cancel confirmation below.
  useEffect(() => {
    function handleBeforeUnload(e: BeforeUnloadEvent) {
      if (!isDirty) return;
      e.preventDefault();
      e.returnValue = "";
    }
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [isDirty]);

  function set(field: string, value: string) {
    setForm((prev) => ({ ...prev, [field]: value }));
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  }

  function fieldClass(key: string) {
    return fieldErrors[key] ? inputErrorClass : inputClass;
  }

  function FieldError({ field }: { field: string }) {
    if (!fieldErrors[field]) return null;
    return <p className="mt-1 text-xs font-medium text-red-600">{fieldErrors[field]}</p>;
  }

  function validate(): Record<string, string> {
    const errors: Record<string, string> = {};
    const name = form.name.trim();
    const phone = form.phone.trim();
    const email = form.email.trim();
    const company = form.company.trim();
    const notes = form.notes.trim();

    if (!name) errors.name = "Name is required.";
    else if (name.length < 2) errors.name = "Name must be at least 2 characters.";
    else if (name.length > 80) errors.name = "Name must be 80 characters or less.";
    else if (!NAME_PATTERN.test(name)) {
      errors.name = "Name can contain letters, spaces, apostrophes, hyphens, and periods only.";
    }

    if (!phone) errors.phone = "Phone is required.";
    else if (!/^\d{10}$/.test(phone)) errors.phone = "Phone must contain exactly 10 digits.";

    if (email && !EMAIL_PATTERN.test(email)) errors.email = "Enter a valid email address.";
    else if (email.length > 255) errors.email = "Email must be 255 characters or less.";

    if (company.length > 100) errors.company = "Company must be 100 characters or less.";

    if (!form.source) errors.source = "Please select a source.";

    if (notes.length > 500) errors.notes = "Notes must be 500 characters or less.";

    for (const setting of fieldSettings) {
      if (!setting.active) continue;

      const value = form[setting.key]?.trim() ?? "";
      if (setting.required && !value) {
        errors[setting.key] = `${setting.label} is required.`;
        continue;
      }
      if (value && setting.type === "number" && !Number.isFinite(Number(value))) {
        errors[setting.key] = `${setting.label} must be a valid number.`;
        continue;
      }
      if (value && setting.type !== "textarea" && value.length > 255) {
        errors[setting.key] = `${setting.label} must be 255 characters or less.`;
      }
    }

    return errors;
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const errors = validate();
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      setError("Please fix the highlighted field(s) below.");
      const firstKey = Object.keys(errors)[0];
      const el = document.getElementById(`field-${firstKey}`);
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
      el?.focus();
      return;
    }

    setFieldErrors({});
    setError("");
    setSaving(true);
    try {
      const extraFields = fieldSettings
        .filter((setting) => setting.active)
        .reduce<Record<LeadExtraFieldKey, string | null>>((acc, setting) => {
          acc[setting.key] = form[setting.key].trim() || null;
          return acc;
        }, {} as Record<LeadExtraFieldKey, string | null>);

      const body = {
        name: form.name.trim(),
        email: form.email.trim() || null,
        phone: form.phone.trim(),
        company: form.company.trim() || null,
        source: form.source,
        status: form.status,
        notes: form.notes.trim() || null,
        ...extraFields,
      };

      if (leadId) {
        await api.put<ApiResponse<Lead>>(`/leads/${leadId}`, body);
        sessionStorage.setItem("lead_success_message", "Lead updated successfully.");
        router.push(`/leads/${leadId}`);
      } else {
        const res = await api.post<ApiResponse<Lead>>("/leads", body);
        sessionStorage.setItem("lead_success_message", "Lead added successfully.");
        router.push(`/leads/${res.data.id}`);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Save failed");
    } finally {
      setSaving(false);
    }
  }

  function handleCancelClick() {
    if (isDirty) {
      setConfirmingLeave(true);
    } else {
      router.back();
    }
  }

  return (
    <>
      <form onSubmit={handleSubmit} className="space-y-8">
        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
            {error}
          </div>
        )}

        <section className="rounded-2xl border border-gray-200/50 bg-transparent p-5 sm:p-6">
          <div className="mb-5 flex flex-col gap-3 border-b border-gray-200/50 pb-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className={sectionTitleClass}>Lead Details</p>
              <p className="mt-1 text-sm text-gray-500">Primary contact and pipeline information.</p>
            </div>
            <span className="w-fit rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">
              Required fields marked *
            </span>
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <div className="lg:col-span-6">
              <label className={labelClass} htmlFor="field-name">
                Name <span className="text-red-500">*</span>
              </label>
              <input
                id="field-name"
                value={form.name}
                onChange={(e) =>
                  set("name", e.target.value.replace(/[^\p{L}\p{M}\s.'-]/gu, ""))
                }
                required
                minLength={2}
                maxLength={80}
                className={fieldClass("name")}
                placeholder="John Doe"
              />
              <div className="mt-1 flex items-center justify-between">
                <FieldError field="name" />
                <span className="ml-auto text-[11px] text-gray-400">{form.name.length}/80</span>
              </div>
            </div>

            <div className="lg:col-span-3">
              <label className={labelClass} htmlFor="field-email">Email</label>
              <input
                id="field-email"
                type="email"
                value={form.email}
                onChange={(e) => set("email", e.target.value)}
                maxLength={255}
                className={fieldClass("email")}
                placeholder="name@company.com"
              />
              <FieldError field="email" />
            </div>

            <div className="lg:col-span-3">
              <label className={labelClass} htmlFor="field-phone">Phone</label>
              <input
                id="field-phone"
                value={form.phone}
                onChange={(e) => set("phone", e.target.value.replace(/\D/g, "").slice(0, 10))}
                inputMode="numeric"
                autoComplete="tel"
                pattern="[0-9]{10}"
                minLength={10}
                maxLength={10}
                required
                className={fieldClass("phone")}
                placeholder="9876543210"
              />
              <FieldError field="phone" />
            </div>

            <div className="lg:col-span-6">
              <label className={labelClass} htmlFor="field-company">Company</label>
              <input
                id="field-company"
                value={form.company}
                onChange={(e) => set("company", e.target.value)}
                maxLength={100}
                className={fieldClass("company")}
                placeholder="Company name"
              />
              <div className="mt-1 flex items-center justify-between">
                <FieldError field="company" />
                <span className="ml-auto text-[11px] text-gray-400">{form.company.length}/100</span>
              </div>
            </div>

            <div className="lg:col-span-3">
              <label className={labelClass} htmlFor="field-source">
                Source <span className="text-red-500">*</span>
              </label>
              <select
                id="field-source"
                value={form.source}
                onChange={(e) => set("source", e.target.value)}
                required
                className={fieldClass("source")}
              >
                {SOURCES.map((s) => (
                  <option key={s} value={s}>
                    {s === "" ? "-- Select --" : s.replace("_", " ").replace(/^\w/, (c) => c.toUpperCase())}
                  </option>
                ))}
              </select>
              <FieldError field="source" />
            </div>

            <div className="lg:col-span-3">
              <label className={labelClass} htmlFor="field-status">Status</label>
              <select
                id="field-status"
                value={form.status}
                onChange={(e) => set("status", e.target.value)}
                className={inputClass}
              >
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {STATUS_LABELS[s]}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </section>

        <section className="rounded-2xl border border-gray-200/50 bg-transparent p-5 sm:p-6">
          <div className="mb-5 border-b border-gray-200/50 pb-4">
            <p className={sectionTitleClass}>Additional Information</p>
            <p className="mt-1 text-sm text-gray-500">Only active fields selected by admin appear here.</p>
          </div>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
            {fieldSettings.map((setting) => {
              if (!setting.active) return null;

              return (
                <div key={setting.key} className={setting.type === "textarea" ? "md:col-span-2 xl:col-span-3" : undefined}>
                  <label className={labelClass} htmlFor={`field-${setting.key}`}>
                    {setting.label} {setting.required && <span className="text-red-500">*</span>}
                  </label>
                 {setting.type === "textarea" ? (
    <textarea
      id={`field-${setting.key}`}
      value={form[setting.key] ?? ""}
      onChange={(e) => set(setting.key, e.target.value)}
      required={setting.required}
      rows={3}
      className={`${fieldClass(setting.key)} min-h-28 resize-y`}
    />
  ) : setting.type === "number" ? (
    <input
      id={`field-${setting.key}`}
      type="number"
      value={form[setting.key] ?? ""}
      onChange={(e) => set(setting.key, e.target.value)}
      required={setting.required}
      maxLength={255}
      className={fieldClass(setting.key)}
    />
  ) : (
    <input
      id={`field-${setting.key}`}
      type="text"
      value={form[setting.key] ?? ""}
      onChange={(e) => set(setting.key, e.target.value)}
      required={setting.required}
      maxLength={255}
      className={fieldClass(setting.key)}
    />
  )}
                  <FieldError field={setting.key} />
                </div>
              );
            })}
          </div>
        </section>

        <section className="rounded-2xl border border-gray-200/50 bg-transparent p-5 sm:p-6">
          <label className={labelClass} htmlFor="field-notes">Notes</label>
          <textarea
            id="field-notes"
            value={form.notes}
            onChange={(e) => set("notes", e.target.value)}
            rows={4}
            maxLength={500}
            className={`${fieldClass("notes")} min-h-32 resize-y`}
            placeholder="Add context, call notes, or special requirements..."
          />
          <div className="mt-1 flex items-center justify-between">
            <FieldError field="notes" />
            <span className="ml-auto text-[11px] text-gray-400">{form.notes.length}/500</span>
          </div>
        </section>

        <div className="sticky bottom-0 z-10 mt-8 flex flex-col gap-3 border-t border-gray-200/50 bg-background/95 py-4 backdrop-blur sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={handleCancelClick}
            className="rounded-xl border border-gray-300 px-5 py-3 text-sm font-semibold text-gray-700 transition hover:bg-gray-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rounded-xl bg-blue-600 px-6 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-blue-700 disabled:bg-blue-400"
          >
            {saving ? "Saving..." : leadId ? "Save Changes" : "Create Lead"}
          </button>
        </div>
      </form>

      <ConfirmDialog
        open={confirmingLeave}
        title="Discard unsaved changes?"
        message="You have entered information on this form that hasn't been saved. Leaving now will discard it."
        confirmLabel="Discard changes"
        cancelLabel="Keep editing"
        destructive
        onConfirm={() => router.back()}
        onCancel={() => setConfirmingLeave(false)}
      />
    </>
  );
}
