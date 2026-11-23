"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { FaCheckCircle, FaMobileAlt, FaPaperPlane, FaSms, FaWhatsapp } from "react-icons/fa";
import Layout from "@/components/Layout";
import { api, ApiResponse } from "@/lib/api";
import { useAuth } from "@/lib/auth";

interface MessageSettings {
  message?: string;
  sms_message?: string;
  whatsapp_message?: string;
  gap?: string;
  incoming_enabled?: boolean;
  outgoing_enabled?: boolean;
  missed_enabled?: boolean;
  sms_enabled?: boolean;
  unknown_only?: boolean;
  sim_slot?: number | string;
}

const GAP_OPTIONS = [
  ["1_hour", "1 Hour"], ["1_day", "1 Day"], ["2_days", "2 Days"],
  ["5_days", "5 Days"], ["10_days", "10 Days"], ["20_days", "20 Days"],
  ["30_days", "30 Days"], ["never", "Never"],
] as const;

export default function SmsSettingsPage() {
  const { isAdmin, loading: authLoading } = useAuth();
  const router = useRouter();
  const [smsMessage, setSmsMessage] = useState("");
  const [whatsAppMessage, setWhatsAppMessage] = useState("");
  const [gap, setGap] = useState("5_days");
  const [incomingEnabled, setIncomingEnabled] = useState(true);
  const [outgoingEnabled, setOutgoingEnabled] = useState(true);
  const [missedEnabled, setMissedEnabled] = useState(true);
  const [smsEnabled, setSmsEnabled] = useState(true);
  const [unknownOnly, setUnknownOnly] = useState(false);
  const [simSlot, setSimSlot] = useState(1);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");

  const loadSettings = useCallback(() => {
    setLoading(true);
    setError("");
    api.get<ApiResponse<MessageSettings>>("/app-settings/post-call-sms")
      .then(({ data }) => {
        setSmsMessage(data.sms_message ?? data.message ?? "");
        setWhatsAppMessage(data.whatsapp_message ?? "");
        setGap(data.gap ?? "5_days");
        setIncomingEnabled(data.incoming_enabled ?? true);
        setOutgoingEnabled(data.outgoing_enabled ?? true);
        setMissedEnabled(data.missed_enabled ?? true);
        setSmsEnabled(data.sms_enabled ?? true);
        setUnknownOnly(data.unknown_only ?? false);
        setSimSlot(Number(data.sim_slot) === 2 ? 2 : 1);
      })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "Failed to load message settings."))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!authLoading && !isAdmin) {
      router.replace("/dashboard");
      return;
    }
    if (!authLoading && isAdmin) {
      loadSettings();
    }
  }, [authLoading, isAdmin, router, loadSettings]);

  async function handleSave() {
    const trimmedSms = smsMessage.trim();
    const trimmedWhatsApp = whatsAppMessage.trim();
    if (!trimmedSms || !trimmedWhatsApp) {
      setError("Enter both the SMS and WhatsApp messages before saving.");
      return;
    }
    setSaving(true);
    setSaved(false);
    setError("");
    try {
      const response = await api.put<ApiResponse<MessageSettings>>("/app-settings/post-call-sms", {
        sms_message: trimmedSms,
        whatsapp_message: trimmedWhatsApp,
        gap,
        incoming_enabled: incomingEnabled,
        outgoing_enabled: outgoingEnabled,
        missed_enabled: missedEnabled,
        sms_enabled: smsEnabled,
        unknown_only: unknownOnly,
        sim_slot: simSlot,
      });
      setSmsMessage(response.data.sms_message ?? trimmedSms);
      setWhatsAppMessage(response.data.whatsapp_message ?? trimmedWhatsApp);
      setSaved(true);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to save message settings.");
    } finally {
      setSaving(false);
    }
  }

  const disabled = loading || saving;
  return <Layout><div className="min-h-full bg-[#f7fbfb] p-4 sm:p-6 lg:p-8">
    <div className="mx-auto max-w-5xl">
      <header className="relative mb-6 overflow-hidden rounded-2xl bg-gradient-to-br from-[#005f5c] via-[#006A68] to-[#0b8581] px-6 py-7 text-white shadow-lg shadow-teal-950/15 sm:px-8">
        <div className="absolute -right-10 -top-12 h-48 w-48 rounded-full bg-white/10" />
        <div className="absolute -bottom-16 right-28 h-40 w-40 rounded-full border border-white/15" />
        <div className="relative flex items-start gap-4"><div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white/15 ring-1 ring-white/25"><FaPaperPlane className="h-5 w-5" /></div><div><p className="mb-1 text-xs font-semibold uppercase tracking-[0.2em] text-teal-100">Automation centre</p><h1 className="text-2xl font-bold tracking-tight">Message Settings</h1><p className="mt-1 max-w-xl text-sm text-teal-50/85">Create a consistent post-call follow-up experience with distinct SMS and WhatsApp messages.</p></div></div>
      </header>
    {saved && <Notice type="success" text="Message settings saved. Mobile users will receive the new settings before their next call." />}
    {error && <Notice type="error" text={error} onRetry={loadSettings} />}
    <div className="grid gap-5 lg:grid-cols-[1.25fr_0.75fr]">
      <div className="space-y-5">
        <MessageField id="sms-message" label="SMS Message" hint="Enter the SMS sent after each call" value={smsMessage} disabled={disabled} onChange={setSmsMessage} icon={<FaSms />} accent="blue" />
        <MessageField id="whatsapp-message" label="WhatsApp Message" hint="Enter the WhatsApp message prepared after each call" value={whatsAppMessage} disabled={disabled} onChange={setWhatsAppMessage} icon={<FaWhatsapp />} accent="green" />
      </div>
      <div className="space-y-5">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><div className="mb-4 flex items-center gap-3"><div className="rounded-xl bg-slate-100 p-2 text-slate-600"><FaMobileAlt /></div><div><h2 className="font-semibold text-slate-900">Sending details</h2><p className="text-xs text-slate-500">Select the device SIM and frequency.</p></div></div><p className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">SIM slot</p><div className="grid grid-cols-2 gap-2">{[1, 2].map((slot) => <ChoiceButton key={slot} label={`SIM ${slot}`} selected={simSlot === slot} disabled={disabled} onClick={() => setSimSlot(slot)} />)}</div><p className="mb-2 mt-5 text-xs font-semibold uppercase tracking-wider text-slate-400">Message gap</p><div className="flex flex-wrap gap-2">{GAP_OPTIONS.map(([value, label]) => <ChoiceButton key={value} label={label} selected={gap === value} disabled={disabled} onClick={() => setGap(value)} />)}</div></section>
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"><div className="border-b border-slate-100 px-5 py-4"><h2 className="font-semibold text-slate-900">Automation rules</h2><p className="mt-0.5 text-xs text-slate-500">Choose when follow-up messages are prepared.</p></div><div className="px-5"><Toggle label="Incoming calls" description="After a received call ends" checked={incomingEnabled} disabled={disabled} onChange={setIncomingEnabled} /><Toggle label="Outgoing calls" description="After a placed call ends" checked={outgoingEnabled} disabled={disabled} onChange={setOutgoingEnabled} /><Toggle label="Missed calls" description="For unanswered calls" checked={missedEnabled} disabled={disabled} onChange={setMissedEnabled} /><Toggle label="Send text SMS" description="Enable automatic SMS delivery" checked={smsEnabled} disabled={disabled} onChange={setSmsEnabled} /><Toggle label="Unknown numbers only" description="Skip contacts already in the CRM" checked={unknownOnly} disabled={disabled} onChange={setUnknownOnly} /></div></section>
      </div>
    </div>
    <div className="sticky bottom-4 mt-6 flex items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white/95 p-4 shadow-lg shadow-slate-900/10 backdrop-blur"><p className="hidden text-sm text-slate-500 sm:block">Changes apply to mobile users before their next call.</p><button type="button" onClick={handleSave} disabled={disabled || !smsMessage.trim() || !whatsAppMessage.trim()} className="ml-auto inline-flex items-center gap-2 rounded-xl bg-[#006A68] px-5 py-2.5 text-sm font-semibold text-white shadow-md shadow-teal-900/20 transition-all hover:-translate-y-0.5 hover:bg-[#005552] disabled:translate-y-0 disabled:bg-teal-300">{saving ? "Saving..." : <><FaCheckCircle />Save settings</>}</button></div>
    </div>
  </div></Layout>;
}

function Notice({ type, text, onRetry }: { type: "success" | "error"; text: string; onRetry?: () => void }) {
  return (
    <div className={`mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${type === "success" ? "border-green-200 bg-green-50 text-green-700" : "border-red-200 bg-red-50 text-red-700"}`}>
      <span>{text}</span>
      {onRetry && (
        <button type="button" onClick={onRetry} className="font-semibold underline underline-offset-2">
          Retry
        </button>
      )}
    </div>
  );
}

function ChoiceButton({ label, selected, disabled, onClick }: { label: string; selected: boolean; disabled: boolean; onClick: () => void }) {
  return <button type="button" disabled={disabled} onClick={onClick} className={`rounded-xl border px-3 py-2 text-sm font-medium transition-all disabled:cursor-not-allowed disabled:opacity-50 ${selected ? "border-[#12BDB8] bg-teal-50 text-[#006A68] shadow-sm" : "border-slate-200 text-slate-600 hover:border-teal-200 hover:bg-slate-50"}`}>{label}</button>;
}

function Toggle({ label, description, checked, disabled, onChange }: { label: string; description: string; checked: boolean; disabled: boolean; onChange: (value: boolean) => void }) {
  return <label className="flex cursor-pointer items-center justify-between gap-4 border-b border-slate-100 py-3.5 last:border-0"><span><span className="block text-sm font-medium text-slate-800">{label}</span><span className="mt-0.5 block text-xs text-slate-500">{description}</span></span><input type="checkbox" checked={checked} disabled={disabled} onChange={(event) => onChange(event.target.checked)} className="h-5 w-9 cursor-pointer appearance-none rounded-full bg-slate-200 p-0.5 transition-colors checked:bg-[#006A68] after:block after:h-4 after:w-4 after:rounded-full after:bg-white after:shadow-sm after:transition-transform checked:after:translate-x-4 disabled:cursor-not-allowed" /></label>;
}

function MessageField({ id, label, hint, value, disabled, onChange, icon, accent }: { id: string; label: string; hint: string; value: string; disabled: boolean; onChange: (value: string) => void; icon: React.ReactNode; accent: "blue" | "green" }) {
  const styles = accent === "blue" ? "bg-blue-50 text-blue-600 focus:ring-blue-200" : "bg-emerald-50 text-emerald-600 focus:ring-emerald-200";
  return <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"><div className="flex items-center gap-3 border-b border-slate-100 px-5 py-4"><div className={`rounded-xl p-2.5 ${styles}`}>{icon}</div><div><label htmlFor={id} className="block font-semibold text-slate-900">{label}</label><p className="text-xs text-slate-500">{hint}</p></div></div><div className="p-5"><textarea id={id} value={value} onChange={(event) => onChange(event.target.value)} disabled={disabled} maxLength={1000} rows={7} className={`w-full resize-y rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm leading-6 text-slate-700 outline-none transition-colors placeholder:text-slate-400 focus:border-transparent focus:bg-white focus:ring-2 disabled:bg-slate-100 ${styles.split(" ").at(-1)}`} placeholder={disabled && !value ? "Loading..." : hint} /><div className="mt-2 flex justify-end text-xs text-slate-400">{value.length}/1000</div></div></section>;
}
