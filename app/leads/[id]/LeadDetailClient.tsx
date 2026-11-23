"use client";
import { useEffect, useRef, useState, FormEvent } from "react";
import { useParams, usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import { FaArrowLeft, FaCheck, FaCopy, FaMapMarkerAlt, FaPhoneAlt, FaWhatsapp } from "react-icons/fa";
import Layout from "@/components/Layout";
import ConfirmDialog from "@/components/ConfirmDialog";
import { api, Lead, Followup, User, ApiResponse } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import {
  HANDOFF_REASON_LABELS,
  LeadDetailResponse,
  LeadHandoffMeta,
  ROLE_LABELS,
  formatHandoffDate,
  useLeadHandoff,
} from "@/lib/leadHandoff";

const STATUS_COLORS: Record<string, string> = {
  new: "bg-primary/20 text-primary border border-primary/30",
  interested: "bg-primary/15 text-primary border border-primary/20",
  followup: "bg-primary/10 text-primary/90 border border-primary/20",
  demo: "bg-amber-500/15 text-amber-700 border border-amber-500/25 dark:text-amber-400",
  converted: "bg-primary text-primary-foreground border border-primary shadow-sm",
  closed: "bg-input/50 text-foreground/50 border border-border/50",
  not_interested: "bg-foreground/5 text-foreground/60 border border-foreground/10",
};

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

const LEAD_UPDATE_FIELDS = [
  "name",
  "email",
  "phone",
  "company",
  "source",
  "status",
  "notes",
  "address",
  "city",
  "state",
  "country",
  "pin_code",
  "referral_name",
  "industry_type",
  "business_type",
  "product_service_interested_in",
  "budget",
  "documents",
  "annual_turnover",
  "gst_number",
  "requirement",
] as const;

function getLeadIdFromPath(pathname: string, fallback: string) {
  const match = pathname.match(/\/leads\/([^/]+)(?:\/edit)?\/?$/);
  return match?.[1] ?? fallback;
}

function formatFollowupDate(dateStr: string) {
  try {
    const d = new Date(dateStr);
    return d.toLocaleString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    });
  } catch {
    return dateStr;
  }
}

function formatLabel(value: string | null | undefined) {
  if (!value) return "—";
  return value.replace(/_/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function leadAddress(lead: Lead) {
  return [lead.address, lead.city, lead.state, lead.pin_code, lead.country]
    .filter((part): part is string => typeof part === "string" && part.trim().length > 0)
    .filter((part, index, parts) => parts.indexOf(part) === index)
    .join(", ");
}

export default function LeadDetailPage() {
  const { id: routeId } = useParams<{ id: string }>();
  const pathname = usePathname();
  const id = getLeadIdFromPath(pathname, routeId);
  const router = useRouter();
  const { isAdmin, user } = useAuth();
  const handoff = useLeadHandoff();

  const [lead, setLead] = useState<Lead | null>(null);
  // Lead handoff: present only while the backend feature is on.
  const [handoffMeta, setHandoffMeta] = useState<LeadHandoffMeta | null>(null);
  const [handoffNote, setHandoffNote] = useState("");
  const [confirmingHandoff, setConfirmingHandoff] = useState(false);
  const [askForward, setAskForward] = useState(false);
  const assignSelectRef = useRef<HTMLSelectElement>(null);
  const [followups, setFollowups] = useState<Followup[]>([]);
  const [salesUsers, setSalesUsers] = useState<User[]>([]);
  const [successMessage, setSuccessMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [callNotes, setCallNotes] = useState("");
  const [savingCallNotes, setSavingCallNotes] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [copiedField, setCopiedField] = useState<"phone" | "email" | null>(null);

  // quick-status form
  const [newStatus, setNewStatus] = useState("");
  const [updatingStatus, setUpdatingStatus] = useState(false);

  // assign form
  const [assignTo, setAssignTo] = useState("");
  const [assigning, setAssigning] = useState(false);

  // followup form
  const [note, setNote] = useState("");
  const [nextDate, setNextDate] = useState("");
  const [nextTime, setNextTime] = useState("09:00");
  const [addingFollowup, setAddingFollowup] = useState(false);

  useEffect(() => {
    const message = sessionStorage.getItem("lead_success_message");
    if (!message) return;

    sessionStorage.removeItem("lead_success_message");
    setSuccessMessage(message);
  }, []);

  useEffect(() => {
    Promise.all([
      api.get<LeadDetailResponse>(`/leads/${id}`),
      api.get<ApiResponse<Followup[]>>(`/leads/${id}/followups`),
    ]).then(([lr, fr]) => {
      setLead(lr.data);
      setHandoffMeta(lr.meta ?? null);
      setNewStatus(lr.data.status);
      setCallNotes(lr.data.call_notes ?? "");
      setFollowups(fr.data);
    }).finally(() => setLoading(false));

    if (isAdmin) {
      // WEB-F02: the backend's POST /leads/{id}/assign only accepts an
      // active sales/sales_employee user in this tenant (LeadController::
      // assign() 422s otherwise) - GET /users returns every role and every
      // status, so this list must be filtered client-side to match what
      // the assign endpoint will actually accept.
      api.get<ApiResponse<User[]>>("/users").then((r) =>
        setSalesUsers(
          r.data.filter(
            (u) => (u.role === "sales" || (u.role as string) === "sales_employee") && u.status === "active"
          )
        )
      );
    }
  }, [id, isAdmin]);

  async function handleStatusUpdate() {
    if (!lead || newStatus === lead.status) return;
    setUpdatingStatus(true);
    setSuccessMessage("");
    setErrorMessage("");
    try {
      let updatedSuccessfully = false;

      // 1. Attempt PATCH /leads/{id}/status
      try {
        const res = await api.patch<ApiResponse<Lead | { status: string }>>(`/leads/${id}/status`, { status: newStatus });
        if (res?.data && typeof res.data === "object" && "name" in res.data && res.data.name) {
          setLead(res.data as Lead);
          setNewStatus((res.data as Lead).status);
          updatedSuccessfully = true;
        } else if (res?.success) {
          setLead((prev) => (prev ? { ...prev, status: newStatus as Lead["status"] } : null));
          updatedSuccessfully = true;
        }
      } catch {
        // Fallback to PUT /leads/{id} if PATCH endpoint isn't mapped
        const body = LEAD_UPDATE_FIELDS.reduce<Record<string, unknown>>((acc, field) => {
          acc[field] = lead[field] ?? null;
          return acc;
        }, {});

        const putRes = await api.put<ApiResponse<Lead>>(`/leads/${id}`, {
          ...body,
          status: newStatus,
        });

        if (putRes?.data && typeof putRes.data === "object" && "name" in putRes.data && putRes.data.name) {
          setLead(putRes.data);
          setNewStatus(putRes.data.status);
          updatedSuccessfully = true;
        } else if (putRes?.success) {
          setLead((prev) => (prev ? { ...prev, status: newStatus as Lead["status"] } : null));
          updatedSuccessfully = true;
        }
      }

      // 2. Fetch fresh lead and followups to ensure 100% sync
      const [lr, fr] = await Promise.allSettled([
        api.get<ApiResponse<Lead>>(`/leads/${id}`),
        api.get<ApiResponse<Followup[]>>(`/leads/${id}/followups`),
      ]);

      if (lr.status === "fulfilled" && lr.value?.data && lr.value.data.name) {
        setLead(lr.value.data);
        setNewStatus(lr.value.data.status);
        if (lr.value.data.call_notes !== undefined) {
          setCallNotes(lr.value.data.call_notes ?? "");
        }
        updatedSuccessfully = true;
      }
      if (fr.status === "fulfilled" && fr.value?.data) {
        setFollowups(fr.value.data);
      }

      if (updatedSuccessfully) {
        setSuccessMessage("Status updated successfully.");
        // Lead handoff: offer to forward a lead that just became Interested.
        if (newStatus === "interested" && canHandOffNow()) {
          setAskForward(true);
        }
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to update status.");
    } finally {
      setUpdatingStatus(false);
    }
  }

  async function handleAssign() {
    if (!assignTo || !lead) return;
    setAssigning(true);
    setSuccessMessage("");
    setErrorMessage("");
    try {
      const assignedUser: User | null = salesUsers.find((u) => u.id === Number(assignTo)) ?? null;

      try {
        const res = await api.post<ApiResponse<Lead>>(`/leads/${id}/assign`, { assigned_to: Number(assignTo) });
        if (res?.data && typeof res.data === "object" && "name" in res.data && res.data.name) {
          setLead(res.data);
        } else {
          setLead((prev) => (prev ? { ...prev, assigned_to: assignedUser } : null));
        }
      } catch {
        const body = LEAD_UPDATE_FIELDS.reduce<Record<string, unknown>>((acc, field) => {
          acc[field] = lead[field] ?? null;
          return acc;
        }, {});
        const putRes = await api.put<ApiResponse<Lead>>(`/leads/${id}`, {
          ...body,
          assigned_to: Number(assignTo),
        });
        if (putRes?.data && typeof putRes.data === "object" && "name" in putRes.data && putRes.data.name) {
          setLead(putRes.data);
        } else {
          setLead((prev) => (prev ? { ...prev, assigned_to: assignedUser } : null));
        }
      }

      const lr = await api.get<ApiResponse<Lead>>(`/leads/${id}`).catch(() => null);
      if (lr?.data && lr.data.name) {
        setLead(lr.data);
      }
      setSuccessMessage("Lead assigned successfully.");
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to assign lead.");
    } finally {
      setAssigning(false);
    }
  }

  /** Lead handoff: the current user may forward/assign this lead right now. */
  function canHandOffNow() {
    if (handoff.enabled !== true || !lead || handoffMeta?.access === "handed_off") return false;
    return isAdmin || (!!user && lead.assigned_to?.id === user.id);
  }

  /**
   * Lead handoff path (feature on). Unlike handleAssign() there is no PUT
   * fallback: the backend refuses owner changes through edit for sales
   * users, and a 422 here is a real answer to show, not a missing route.
   */
  async function handleHandoff() {
    if (!assignTo || !lead) return;
    setAssigning(true);
    setSuccessMessage("");
    setErrorMessage("");
    try {
      const note = handoffNote.trim();
      await api.post<ApiResponse<Lead>>(`/leads/${id}/assign`, {
        assigned_to: Number(assignTo),
        ...(note ? { note } : {}),
      });

      const [lr, fr] = await Promise.allSettled([
        api.get<LeadDetailResponse>(`/leads/${id}`),
        api.get<ApiResponse<Followup[]>>(`/leads/${id}/followups`),
      ]);
      if (lr.status === "fulfilled" && lr.value?.data?.name) {
        setLead(lr.value.data);
        setNewStatus(lr.value.data.status);
        setHandoffMeta(lr.value.meta ?? null);
      }
      if (fr.status === "fulfilled" && fr.value?.data) {
        setFollowups(fr.value.data);
      }

      const toName = handoff.users.find((u) => u.id === Number(assignTo))?.name ?? "the selected user";
      setAssignTo("");
      setHandoffNote("");
      setSuccessMessage(`Lead assigned to ${toName}.`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to assign lead.");
    } finally {
      setAssigning(false);
      setConfirmingHandoff(false);
    }
  }

  async function handleSaveCallNotes() {
    if (!lead) return;
    setSavingCallNotes(true);
    setSuccessMessage("");
    setErrorMessage("");
    try {
      const body = LEAD_UPDATE_FIELDS.reduce<Record<string, unknown>>((acc, field) => {
        acc[field] = lead[field] ?? null;
        return acc;
      }, {});

      const res = await api.put<ApiResponse<Lead>>(`/leads/${id}`, {
        ...body,
        call_notes: callNotes.trim() ? callNotes : null,
      });

      if (res?.data && typeof res.data === "object" && "name" in res.data && res.data.name) {
        setLead(res.data);
        setCallNotes(res.data.call_notes ?? "");
      } else {
        setLead((prev) => (prev ? { ...prev, call_notes: callNotes.trim() ? callNotes : null } : null));
      }

      const lr = await api.get<ApiResponse<Lead>>(`/leads/${id}`).catch(() => null);
      if (lr?.data && lr.data.name) {
        setLead(lr.data);
        setCallNotes(lr.data.call_notes ?? "");
      }
      setSuccessMessage("Call notes saved.");
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to save call notes.");
    } finally {
      setSavingCallNotes(false);
    }
  }

  async function handleAddFollowup(e: FormEvent) {
    e.preventDefault();
    if (!note.trim()) return;
    setAddingFollowup(true);
    setSuccessMessage("");
    setErrorMessage("");
    try {
      const body: Record<string, string> = { note };
      if (nextDate) {
        // Combine date + time into "yyyy-MM-dd HH:mm:ss" — same format the
        // Flutter app sends and what the Laravel backend expects.
        const [year, month, day] = nextDate.split("-");
        const [hour, minute] = nextTime.split(":");
        body.next_followup_datetime = `${year}-${month}-${day} ${hour}:${minute}:00`;
      }
      await api.post<ApiResponse<Followup>>(`/leads/${id}/followups`, body);
      const [followupsRes, lr] = await Promise.allSettled([
        api.get<ApiResponse<Followup[]>>(`/leads/${id}/followups`),
        api.get<ApiResponse<Lead>>(`/leads/${id}`),
      ]);
      if (followupsRes.status === "fulfilled" && followupsRes.value?.data) {
        setFollowups(followupsRes.value.data);
      }
      if (lr.status === "fulfilled" && lr.value?.data && lr.value.data.name) {
        setLead(lr.value.data);
      }
      setNote("");
      setNextDate("");
      setNextTime("09:00");
      setSuccessMessage("Follow-up added.");
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to add follow-up.");
    } finally {
      setAddingFollowup(false);
    }
  }

  async function handleDelete() {
    setDeleting(true);
    setErrorMessage("");
    try {
      await api.delete(`/leads/${id}`);
      router.push("/leads");
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to delete lead.");
      setDeleting(false);
      setConfirmingDelete(false);
    }
  }

  function copyToClipboard(field: "phone" | "email", value: string) {
    navigator.clipboard
      .writeText(value)
      .then(() => {
        setCopiedField(field);
        setTimeout(() => setCopiedField((current) => (current === field ? null : current)), 1500);
      })
      .catch(() => {
        // Clipboard access can be denied by the browser — silently no-op,
        // the value is still visible on screen to copy manually.
      });
  }

  if (loading) {
    return (
      <Layout>
        <div className="flex items-center justify-center h-64 gap-2 text-foreground/50">
          <div className="w-5 h-5 border-2 border-primary border-t-transparent rounded-full animate-spin" />
          Loading…
        </div>
      </Layout>
    );
  }

  if (!lead) {
    return (
      <Layout>
        <div className="p-4 sm:p-6 lg:p-8 text-center text-foreground/40">Lead not found.</div>
      </Layout>
    );
  }

  const address = leadAddress(lead);
  const phone = lead.phone ?? "";
  const whatsAppNumber = phone.replace(/\D/g, "");

  // Lead handoff (all false/empty while the backend feature is off).
  const viewOnly = handoffMeta?.access === "handed_off";
  const handoffHistory = handoffMeta?.handoffs ?? [];
  const myLatestHandoff = user ? handoffHistory.find((h) => h.from_user?.id === user.id) : undefined;
  const showHandoffAssign = canHandOffNow();
  const handoffCandidates = handoff.users.filter((u) => u.id !== lead.assigned_to?.id);
  const selectedHandoffUser = handoff.users.find((u) => u.id === Number(assignTo));
  const showLegacyAssign = isAdmin && handoff.enabled !== true;

  return (
    <Layout>
      <div className="min-h-full bg-background p-4 sm:p-6 lg:p-8">
      <div className="mx-auto max-w-5xl">
        {successMessage && (
          <div
            role="status"
            className="mb-6 rounded-xl border border-primary/20 bg-primary/10 px-4 py-3 text-sm font-medium text-primary"
          >
            {successMessage}
          </div>
        )}
        {errorMessage && (
          <div
            role="alert"
            className="mb-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700"
          >
            {errorMessage}
          </div>
        )}
        {viewOnly && (
          <div
            role="note"
            className="mb-6 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm font-medium text-amber-800 dark:text-amber-300"
          >
            {myLatestHandoff
              ? `You handed this lead to ${myLatestHandoff.to_user?.name ?? "another user"} on ${formatHandoffDate(myLatestHandoff.created_at)}.`
              : "You previously handed this lead off."}{" "}
            It is now with {lead.assigned_to?.name ?? "another user"}. View only.
          </div>
        )}

        {/* Header */}
        <div className="mb-6 overflow-hidden rounded-2xl bg-gradient-to-br from-primary/80 via-primary to-primary/90 p-5 text-primary-foreground shadow-lg shadow-primary/20 sm:p-7">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <Link href="/leads" className="inline-flex items-center gap-1 text-sm text-primary-foreground/70 hover:text-primary-foreground transition-colors">
                <FaArrowLeft className="w-3 h-3" /> Leads
              </Link>
              <h1 className="mt-2 text-2xl font-bold tracking-tight">{lead.name}</h1>
              {lead.company && <p className="text-sm text-primary-foreground/70">{lead.company}</p>}
            </div>
            <div className="flex flex-wrap gap-2">
              {!viewOnly && (
                <Link
                  href={`/leads/${id}/edit`}
                  className="rounded-xl border border-primary-foreground/25 bg-primary-foreground/10 px-4 py-2 text-sm font-semibold text-primary-foreground backdrop-blur transition-colors hover:bg-primary-foreground/20"
                >
                  Edit
                </Link>
              )}
              {isAdmin && (
                <button
                  onClick={() => setConfirmingDelete(true)}
                  className="rounded-xl border border-primary-foreground/20 bg-primary-foreground/10 px-4 py-2 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary-foreground/20"
                >
                  Delete
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left column */}
          <div className="lg:col-span-2 space-y-6">
            {/* Lead info */}
            <div className="rounded-2xl border border-border/50 bg-card p-5 shadow-sm sm:p-6">
              <div className="mb-5 flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 border border-primary/20 font-bold text-primary">
                  {(lead.name || "L").charAt(0).toUpperCase()}
                </div>
                <div>
                  <h2 className="font-semibold text-foreground">Contact profile</h2>
                  <p className="text-xs text-foreground/50">Lead and relationship details</p>
                </div>
              </div>
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                <div>
                  <dt className="text-xs text-foreground/50 mb-0.5">Email</dt>
                  <dd className="flex items-center gap-1.5 text-foreground font-medium">
                    <span className="truncate">{lead.email ?? "—"}</span>
                    {lead.email && (
                      <button
                        type="button"
                        onClick={() => copyToClipboard("email", lead.email as string)}
                        aria-label="Copy email address"
                        title="Copy email address"
                        className="shrink-0 text-foreground/40 hover:text-primary transition-colors"
                      >
                        {copiedField === "email" ? <FaCheck className="h-3 w-3" /> : <FaCopy className="h-3 w-3" />}
                      </button>
                    )}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-foreground/50 mb-0.5">Phone</dt>
                  <dd className="flex items-center gap-1.5 text-foreground font-medium">
                    <span className="truncate">{lead.phone ?? "—"}</span>
                    {lead.phone && (
                      <button
                        type="button"
                        onClick={() => copyToClipboard("phone", lead.phone as string)}
                        aria-label="Copy phone number"
                        title="Copy phone number"
                        className="shrink-0 text-foreground/40 hover:text-primary transition-colors"
                      >
                        {copiedField === "phone" ? <FaCheck className="h-3 w-3" /> : <FaCopy className="h-3 w-3" />}
                      </button>
                    )}
                  </dd>
                </div>
                {[
                  ["Source", formatLabel(lead.source)],
                  ["Priority", formatLabel(lead.priority)],
                  ["Assigned To", lead.assigned_to?.name ?? "Unassigned"],
                  ["Created", lead.created_at ? formatFollowupDate(lead.created_at) : "—"],
                ].map(([label, val]) => (
                  <div key={label}>
                    <dt className="text-xs text-foreground/50 mb-0.5">{label}</dt>
                    <dd className="text-foreground font-medium">{val}</dd>
                  </div>
                ))}
              </dl>
              {address && (
                <div className="mt-4 flex items-start gap-2 border-t border-border/50 pt-4">
                  <FaMapMarkerAlt className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
                  <div>
                    <p className="text-xs text-foreground/50">Address</p>
                    <p className="text-sm font-medium text-foreground">{address}</p>
                  </div>
                </div>
              )}
              {phone && !viewOnly && (
                <div className="mt-4 grid grid-cols-1 gap-2 border-t border-border/50 pt-4 sm:grid-cols-2">
                  <a
                    href={`tel:${phone}`}
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground transition-all hover:brightness-110 shadow-sm shadow-primary/20"
                  >
                    <FaPhoneAlt className="h-3.5 w-3.5" /> Call
                  </a>
                  <a
                    href={`https://wa.me/${whatsAppNumber}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary/20 border border-primary/30 px-4 py-2.5 text-sm font-semibold text-primary transition-all hover:bg-primary/30"
                  >
                    <FaWhatsapp className="h-4 w-4" /> WhatsApp
                  </a>
                </div>
              )}
              {lead.remarks && (
                <div className="mt-4 border-t border-border/50 pt-4">
                  <p className="text-xs text-foreground/50 mb-1">Remarks</p>
                  <p className="text-sm text-foreground/80 whitespace-pre-wrap">{lead.remarks}</p>
                </div>
              )}
              {lead.notes && (
                <div className="mt-4 pt-4 border-t border-border/50">
                  <p className="text-xs text-foreground/50 mb-1">Notes</p>
                  <p className="text-sm text-foreground/80 whitespace-pre-wrap">{lead.notes}</p>
                </div>
              )}
            </div>

            {/* Call notes */}
            <div className="rounded-2xl border border-border/50 bg-card p-5 shadow-sm sm:p-6">
              <h2 className="font-semibold text-foreground mb-4">Call Notes</h2>
              {viewOnly ? (
                <p className="text-sm text-foreground/80 whitespace-pre-wrap">{lead.call_notes || "No call notes."}</p>
              ) : (<>
              <textarea
                value={callNotes}
                onChange={(e) => setCallNotes(e.target.value)}
                rows={4}
                className="w-full px-3 py-2 bg-input border border-border/50 rounded-xl text-sm text-foreground placeholder:text-foreground/40 resize-none focus:outline-none focus:ring-2 focus:ring-primary/40 transition-all"
                placeholder="Add notes from the latest call..."
              />
              <div className="flex justify-end mt-3">
                <button
                  type="button"
                  onClick={handleSaveCallNotes}
                  disabled={savingCallNotes || callNotes === (lead.call_notes ?? "")}
                  className="bg-primary hover:brightness-110 disabled:opacity-40 disabled:cursor-not-allowed text-primary-foreground text-sm font-semibold px-5 py-2 rounded-xl transition-all shadow-sm shadow-primary/20"
                >
                  {savingCallNotes ? "Saving..." : "Save Call Notes"}
                </button>
              </div>
              </>)}
            </div>

            {/* Followups */}
            <div className="overflow-hidden rounded-2xl border border-border/50 bg-card shadow-sm">
              <div className="px-6 py-4 border-b border-border/50 bg-input/30">
                <h2 className="font-semibold text-foreground">Follow-ups</h2>
              </div>

              {/* Add followup form */}
              {!viewOnly && (
              <form onSubmit={handleAddFollowup} className="px-6 py-4 border-b border-border/50 space-y-3">
                <textarea
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Add a follow-up note… (required)"
                  rows={2}
                  className="w-full px-3 py-2 bg-input border border-border/50 rounded-xl text-sm text-foreground placeholder:text-foreground/40 resize-none focus:outline-none focus:ring-2 focus:ring-primary/40 transition-all"
                />
                <div className="flex flex-col sm:flex-row sm:flex-wrap gap-3 sm:items-center">
                  {/* Date picker */}
                  <input
                    type="date"
                    value={nextDate}
                    min={new Date().toISOString().split("T")[0]}
                    onChange={(e) => {
                      setNextDate(e.target.value);
                      if (!e.target.value) setNextTime("09:00");
                    }}
                    className="w-full sm:w-auto px-3 py-2 bg-input border border-border/50 rounded-xl text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40 transition-all"
                  />
                  {/* Time picker — only shown when a date is selected */}
                  {nextDate && (
                    <input
                      type="time"
                      value={nextTime}
                      onChange={(e) => setNextTime(e.target.value)}
                      className="w-full sm:w-auto px-3 py-2 bg-input border border-border/50 rounded-xl text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40 transition-all"
                    />
                  )}
                  <button
                    type="submit"
                    disabled={addingFollowup || !note.trim()}
                    className="sm:ml-auto bg-primary hover:brightness-110 disabled:opacity-40 disabled:cursor-not-allowed text-primary-foreground text-sm font-semibold px-5 py-2 rounded-xl transition-all shadow-sm shadow-primary/20"
                  >
                    {addingFollowup ? "Adding…" : "Add"}
                  </button>
                </div>
                {/* Reminder summary chip */}
                {nextDate && nextTime && (
                  <div className="flex items-center gap-2 bg-primary/10 border border-primary/20 text-primary text-xs font-medium px-3 py-2 rounded-xl">
                    🔔 Reminder will be sent 10 minutes before:{" "}
                    {new Date(`${nextDate}T${nextTime}`).toLocaleString("en-IN", {
                      day: "2-digit",
                      month: "short",
                      year: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                      hour12: true,
                    })}
                  </div>
                )}
              </form>
              )}

              {/* Followup list */}
              <div className="divide-y divide-border/50">
                {followups.length === 0 && (
                  <p className="px-6 py-8 text-center text-foreground/40 text-sm">No follow-ups yet.</p>
                )}
                {followups.map((fu) => (
                  <div key={fu.id} className="px-6 py-4">
                    <div className="flex items-center gap-2 mb-1 flex-wrap">
                      <span className={`text-xs font-medium px-2 py-0.5 rounded-full capitalize ${STATUS_COLORS[fu.status] ?? "bg-input text-foreground/60 border border-border/50"}`}>
                        {STATUS_LABELS[fu.status] ?? fu.status}
                      </span>
                      <span className="text-xs text-foreground/50">
                        {new Date(fu.created_at).toLocaleDateString("en-IN", {
                          day: "2-digit", month: "short", year: "numeric"
                        })}
                      </span>
                      {fu.next_followup_datetime && (
                        <span className="text-xs font-medium text-primary bg-primary/10 border border-primary/20 px-2 py-0.5 rounded-full">
                          📅 Next: {formatFollowupDate(fu.next_followup_datetime)}
                        </span>
                      )}
                    </div>
                    <p className="text-sm text-foreground/80">{fu.note}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Right column */}
          <div className="space-y-4">
            {/* Status */}
            <div className="rounded-2xl border border-border/50 bg-card p-5 shadow-sm">
              <h3 className="text-sm font-semibold text-foreground mb-3">Status</h3>
              {viewOnly ? (
                <span className={`inline-block text-xs font-medium px-2 py-0.5 rounded-full ${STATUS_COLORS[lead.status] ?? "bg-input text-foreground/60 border border-border/50"}`}>
                  {STATUS_LABELS[lead.status] ?? lead.status}
                </span>
              ) : (
              <div className="space-y-2">
                <select
                  value={newStatus}
                  onChange={(e) => setNewStatus(e.target.value)}
                  className="w-full px-3 py-2 bg-input border border-border/50 rounded-xl text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40 transition-all"
                >
                  {STATUSES.map((s) => (
                    <option key={s} value={s}>{STATUS_LABELS[s]}</option>
                  ))}
                </select>
                <button
                  onClick={handleStatusUpdate}
                  disabled={updatingStatus || newStatus === lead.status}
                  className="w-full bg-primary hover:brightness-110 disabled:opacity-40 disabled:cursor-not-allowed text-primary-foreground text-sm font-semibold py-2 rounded-xl transition-all shadow-sm shadow-primary/20"
                >
                  {updatingStatus ? "Saving…" : "Update status"}
                </button>
              </div>
              )}
            </div>

            {/* Assign / forward (lead handoff feature on: admins and the lead's owner) */}
            {showHandoffAssign && (
              <div className="rounded-2xl border border-border/50 bg-card p-5 shadow-sm">
                <h3 className="text-sm font-semibold text-foreground mb-3">{isAdmin ? "Assign To" : "Forward Lead"}</h3>
                {handoffCandidates.length === 0 ? (
                  <p className="text-xs text-foreground/50">No active users to hand this lead to.</p>
                ) : (
                  <div className="space-y-2">
                    <select
                      ref={assignSelectRef}
                      value={assignTo}
                      onChange={(e) => setAssignTo(e.target.value)}
                      aria-label="Hand this lead to"
                      className="w-full px-3 py-2 bg-input border border-border/50 rounded-xl text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40 transition-all"
                    >
                      <option value="">— Select user —</option>
                      {handoffCandidates.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name} ({ROLE_LABELS[u.role] ?? u.role})
                        </option>
                      ))}
                    </select>
                    <textarea
                      value={handoffNote}
                      onChange={(e) => setHandoffNote(e.target.value.slice(0, 500))}
                      rows={2}
                      maxLength={500}
                      placeholder="Note for them (optional), e.g. wants demo Friday"
                      aria-label="Handoff note"
                      className="w-full px-3 py-2 bg-input border border-border/50 rounded-xl text-sm text-foreground placeholder:text-foreground/40 resize-none focus:outline-none focus:ring-2 focus:ring-primary/40 transition-all"
                    />
                    <button
                      onClick={() => (isAdmin ? handleHandoff() : setConfirmingHandoff(true))}
                      disabled={assigning || !assignTo}
                      className="w-full bg-primary/20 border border-primary/30 hover:bg-primary/30 disabled:opacity-40 disabled:cursor-not-allowed text-primary text-sm font-semibold py-2 rounded-xl transition-all"
                    >
                      {assigning ? "Assigning…" : isAdmin ? "Assign" : "Forward"}
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Assign (admin only, handoff feature off — unchanged) */}
            {showLegacyAssign && (
              <div className="rounded-2xl border border-border/50 bg-card p-5 shadow-sm">
                <h3 className="text-sm font-semibold text-foreground mb-3">Assign To</h3>
                {salesUsers.length === 0 ? (
                  <p className="text-xs text-foreground/50">
                    No active sales users to assign yet.{" "}
                    <Link href="/admin/users" className="font-semibold text-primary hover:underline">
                      Add or activate one in Users.
                    </Link>
                  </p>
                ) : (
                  <div className="space-y-2">
                    <select
                      value={assignTo}
                      onChange={(e) => setAssignTo(e.target.value)}
                      className="w-full px-3 py-2 bg-input border border-border/50 rounded-xl text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40 transition-all"
                    >
                      <option value="">— Select user —</option>
                      {salesUsers.map((u) => (
                        <option key={u.id} value={u.id}>{u.name}</option>
                      ))}
                    </select>
                    <button
                      onClick={handleAssign}
                      disabled={assigning || !assignTo}
                      className="w-full bg-primary/20 border border-primary/30 hover:bg-primary/30 disabled:opacity-40 disabled:cursor-not-allowed text-primary text-sm font-semibold py-2 rounded-xl transition-all"
                    >
                      {assigning ? "Assigning…" : "Assign"}
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Handoff history (lead handoff feature on) */}
            {handoffHistory.length > 0 && (
              <div className="rounded-2xl border border-border/50 bg-card p-5 shadow-sm">
                <h3 className="text-sm font-semibold text-foreground mb-3">Handoff History</h3>
                <ol className="space-y-3">
                  {handoffHistory.map((h) => (
                    <li key={h.id} className="text-xs text-foreground/70">
                      <p className="font-medium text-foreground">
                        {h.from_user?.name ?? "Unassigned"} → {h.to_user?.name ?? "Unassigned"}
                      </p>
                      <p className="text-foreground/50">
                        {HANDOFF_REASON_LABELS[h.reason] ?? h.reason} · {formatHandoffDate(h.created_at)}
                        {h.assigned_by && h.assigned_by.id !== h.from_user?.id ? ` · by ${h.assigned_by.name}` : ""}
                      </p>
                      {h.note && <p className="mt-1 whitespace-pre-wrap text-foreground/70">“{h.note}”</p>}
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </div>
        </div>
      </div></div>

      <ConfirmDialog
        open={confirmingHandoff}
        title={`Forward this lead to ${selectedHandoffUser?.name ?? "this user"}?`}
        message="You will still be able to see this lead under Handed Off, but you will no longer be able to edit it, change its status or add follow-ups. Your pending follow-ups move to them."
        confirmLabel="Forward"
        busy={assigning}
        onConfirm={handleHandoff}
        onCancel={() => setConfirmingHandoff(false)}
      />

      <ConfirmDialog
        open={askForward}
        title="Forward this lead?"
        message="This lead is now Interested. Do you want to hand it to an admin or another sales person?"
        confirmLabel="Forward"
        cancelLabel="Not now"
        onConfirm={() => {
          setAskForward(false);
          assignSelectRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
          assignSelectRef.current?.focus();
        }}
        onCancel={() => setAskForward(false)}
      />

      <ConfirmDialog
        open={confirmingDelete}
        title="Delete this lead?"
        message="This cannot be undone."
        confirmLabel="Delete"
        destructive
        busy={deleting}
        onConfirm={handleDelete}
        onCancel={() => setConfirmingDelete(false)}
      />
    </Layout>
  );
}
