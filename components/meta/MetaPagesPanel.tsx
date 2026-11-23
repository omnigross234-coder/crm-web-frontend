"use client";

import { useCallback, useEffect, useState } from "react";
import ConfirmDialog from "@/components/ConfirmDialog";
import {
  metaApi,
  toMetaError,
  formatDateTime,
  type AvailablePage,
  type MetaConnection,
  type MetaForm,
  type MetaPage,
  type MetaScope,
  type MetaUiError,
} from "@/lib/meta";
import { Button, Card, Empty, ErrorPanel, Loading, Notice, PageStatusPill, Pill, SubscriptionPill } from "./MetaUi";

interface Props {
  scope: MetaScope;
  /** Super Admin tenant filter (platform scope only). */
  clientId?: number | null;
  /** Tenant scope: the active Meta connection, used to find/connect Pages. */
  connection?: MetaConnection | null;
  tenantNames?: Record<number, string>;
  onChanged?: () => void;
}

type Flash = { tone: "success" | "error" | "warning"; text: string } | null;

export default function MetaPagesPanel({ scope, clientId, connection, tenantNames, onChanged }: Props) {
  const [pages, setPages] = useState<MetaPage[] | null>(null);
  const [error, setError] = useState<MetaUiError | null>(null);
  const [flash, setFlash] = useState<Flash>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<MetaPage | null>(null);
  const [openForms, setOpenForms] = useState<number | null>(null);

  const load = useCallback(() => {
    setError(null);
    metaApi
      .pages(scope, clientId)
      .then(setPages)
      .catch((e) => setError(toMetaError(e)));
  }, [scope, clientId]);

  useEffect(() => {
    setPages(null);
    load();
  }, [load]);

  async function act(key: string, fn: () => Promise<{ message?: string; data: MetaPage }>, success: string) {
    setBusy(key);
    setFlash(null);
    try {
      const res = await fn();
      setPages((prev) => prev?.map((p) => (p.id === res.data.id ? res.data : p)) ?? prev);
      setFlash({ tone: "success", text: success });
      onChanged?.();
    } catch (e) {
      setFlash({ tone: "error", text: toMetaError(e).message });
    } finally {
      setBusy(null);
    }
  }

  async function disconnect(page: MetaPage) {
    await act(`disconnect-${page.id}`, () => metaApi.disconnectPage(scope, page.id), "Page disconnected. New leads from this Page stop arriving until it's connected again.");
    setConfirm(null);
  }

  return (
    <div className="space-y-5">
      {scope === "tenant" && <ConnectPagesCard connection={connection ?? null} onConnected={() => { load(); onChanged?.(); }} />}

      <Card
        title="Facebook Pages"
        description={scope === "tenant" ? "Pages connected to this account. Leads arrive automatically from subscribed Pages." : "Pages across all accounts (filtered by account if selected)."}
        actions={<Button variant="secondary" onClick={load}>Refresh</Button>}
      >
        {flash && <div className="mb-4"><Notice tone={flash.tone} onDismiss={() => setFlash(null)}>{flash.text}</Notice></div>}
        {error ? (
          <ErrorPanel error={error} onRetry={load} />
        ) : pages === null ? (
          <Loading label="Loading Pages…" />
        ) : pages.length === 0 ? (
          <Empty title="No Facebook Pages connected yet.">
            {scope === "tenant" ? "Connect Meta, then use “Find my Pages” above to connect the Pages whose leads you want." : "No account has connected a Page."}
          </Empty>
        ) : (
          <ul className="divide-y divide-border/60">
            {pages.map((p) => (
              <li key={p.id} className="py-4 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-foreground truncate">{p.name ?? "Unnamed Page"}</p>
                    <p className="text-xs text-foreground/65">
                      Page ID {p.page_id}
                      {scope === "platform" && p.client_id !== undefined && <> · Account: {tenantNames?.[p.client_id] ?? `#${p.client_id}`}</>}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <PageStatusPill status={p.status} />
                      <SubscriptionPill status={p.subscription_status} pageStatus={p.status} />
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {p.status === "connected" && (
                      <Button variant="secondary" busy={busy === `verify-${p.id}`} onClick={() => act(`verify-${p.id}`, () => metaApi.verifySubscription(scope, p.id), "Subscription status checked with Meta.")}>
                        Check subscription
                      </Button>
                    )}
                    {p.status === "connected" && p.subscription_status !== "subscribed" && (
                      <Button busy={busy === `subscribe-${p.id}`} onClick={() => act(`subscribe-${p.id}`, () => metaApi.subscribePage(scope, p.id), "Lead Ads subscription is active. New leads will arrive automatically.")}>
                        Subscribe to leads
                      </Button>
                    )}
                    <Button variant="ghost" onClick={() => setOpenForms(openForms === p.id ? null : p.id)}>
                      {openForms === p.id ? "Hide forms" : "Lead Forms"}
                    </Button>
                    {p.status !== "disconnected" && (
                      <Button variant="secondary" onClick={() => setConfirm(p)} busy={busy === `disconnect-${p.id}`}>Disconnect</Button>
                    )}
                  </div>
                </div>

                <dl className="mt-3 grid grid-cols-1 gap-x-6 gap-y-1 text-xs sm:grid-cols-2 lg:grid-cols-4">
                  <Detail label="Last lead">{formatDateTime(p.last_lead_at)}</Detail>
                  <Detail label="Last webhook">{formatDateTime(p.last_webhook_at)}</Detail>
                  <Detail label="Subscription checked">{formatDateTime(p.subscription_verified_at)}</Detail>
                  <Detail label="Connected">{formatDateTime(p.connected_at)}</Detail>
                </dl>

                {p.status === "needs_reauth" && (
                  <div className="mt-3"><Notice tone="warning">Meta access for this Page needs renewing. {scope === "tenant" ? "Use “Reconnect Meta”, then connect this Page again from “Find my Pages”." : "The account's Client Admin must reconnect Meta."}</Notice></div>
                )}
                {p.status === "connected" && (p.subscription_status === "unsubscribed" || p.subscription_status === "failed") && (
                  <div className="mt-3"><Notice tone="warning">This Page isn&apos;t receiving new leads. Use “Subscribe to leads” to turn it on{p.subscription_error?.code ? ` (last problem: ${p.subscription_error.category})` : ""}.</Notice></div>
                )}
                {openForms === p.id && <FormsList scope={scope} page={p} />}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <ConfirmDialog
        open={confirm !== null}
        title="Disconnect this Page?"
        message={`New leads from “${confirm?.name ?? "this Page"}” will stop arriving. Leads already imported stay in the CRM.\n\nThe Page stays assigned to this account. It does not become available to other accounts. Connect it again at any time.`}
        confirmLabel="Disconnect Page"
        destructive
        busy={confirm !== null && busy === `disconnect-${confirm.id}`}
        onConfirm={() => confirm && disconnect(confirm)}
        onCancel={() => setConfirm(null)}
      />
    </div>
  );
}

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-1.5">
      <dt className="text-foreground/65">{label}:</dt>
      <dd className="text-foreground/85">{children}</dd>
    </div>
  );
}

// ── Forms ──────────────────────────────────────────────────────────────────

/**
 * Read-only list of the Page's server-verified Lead Forms (Phase 7 form
 * source: forms the backend has tied to this exact connected Page). There is
 * deliberately no way to enter or register a Form ID here; only these forms
 * can be chosen for a historical sync, and the backend re-checks ownership.
 */
function FormsList({ scope, page }: { scope: MetaScope; page: MetaPage }) {
  const [forms, setForms] = useState<MetaForm[] | null>(null);
  const [error, setError] = useState<MetaUiError | null>(null);

  const load = useCallback(() => {
    setError(null);
    metaApi.forms(scope, page.id).then((r) => setForms(r.data)).catch((e) => setError(toMetaError(e)));
  }, [scope, page.id]);
  useEffect(load, [load]);

  return (
    <div className="mt-4 rounded-xl border border-border/60 bg-input/20 p-4">
      <h3 className="text-sm font-semibold text-foreground">Lead Forms on this Page</h3>
      <p className="mt-0.5 text-xs text-foreground/70">
        Forms verified by the server for this Page. A form appears here once Meta delivers a lead from it for this Page; only these forms can be used to import past leads.
      </p>
      <div className="mt-3">
        {error ? (
          <ErrorPanel error={error} onRetry={load} />
        ) : forms === null ? (
          <Loading label="Loading forms…" />
        ) : forms.length === 0 ? (
          <Empty title="No verified Lead Forms yet.">A form appears automatically after Meta delivers its first lead for this Page.</Empty>
        ) : (
          <ul className="space-y-2">
            {forms.map((f) => (
              <li key={f.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-card px-3 py-2 text-sm">
                <span className="min-w-0">
                  <span className="font-medium text-foreground">{f.name ?? "Lead Form"}</span>
                  <span className="ml-2 text-xs text-foreground/65">ID {f.form_id}</span>
                </span>
                {/* import_enabled is not enforced anywhere yet, so no Import on/off badge is shown. */}
                <span className="flex items-center gap-2 text-xs text-foreground/65">
                  Last seen {formatDateTime(f.last_seen_at)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

// ── Find & connect Pages (tenant) ──────────────────────────────────────────

function ConnectPagesCard({ connection, onConnected }: { connection: MetaConnection | null; onConnected: () => void }) {
  const [available, setAvailable] = useState<AvailablePage[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<MetaUiError | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [flash, setFlash] = useState<Flash>(null);

  const usable = connection !== null && !connection.needs_reconnect;

  async function find() {
    if (!connection) return;
    setLoading(true);
    setError(null);
    setFlash(null);
    try {
      setAvailable((await metaApi.availablePages(connection.id)).data);
    } catch (e) {
      setError(toMetaError(e));
    } finally {
      setLoading(false);
    }
  }

  async function connect(p: AvailablePage) {
    if (!connection) return;
    setBusy(p.page_id);
    setFlash(null);
    try {
      await metaApi.connectPage(connection.id, p.page_id);
      setAvailable((prev) => prev?.map((x) => (x.page_id === p.page_id ? { ...x, state: "connected" } : x)) ?? prev);
      setFlash({ tone: "success", text: `“${p.name ?? "Page"}” connected. Subscribe it to leads below to start receiving them.` });
      onConnected();
    } catch (e) {
      const err = toMetaError(e);
      if (err.code === "page_already_connected") {
        setAvailable((prev) => prev?.map((x) => (x.page_id === p.page_id ? { ...x, state: "unavailable" } : x)) ?? prev);
      }
      setFlash({ tone: "error", text: err.message });
    } finally {
      setBusy(null);
    }
  }

  return (
    <Card
      title="Connect a Facebook Page"
      description="Pages you manage in Meta. Only Pages you can advertise on can deliver leads."
      actions={<Button onClick={find} disabled={!usable} busy={loading}>Find my Pages</Button>}
    >
      {!connection ? (
        <Empty title="Connect Meta first.">Use “Connect Meta” above, then come back here to choose Pages.</Empty>
      ) : connection.needs_reconnect ? (
        <Notice tone="warning">Your Meta connection needs renewing before Pages can be added. Use “Reconnect Meta” above.</Notice>
      ) : error ? (
        <ErrorPanel error={error} onRetry={find} />
      ) : available === null ? (
        <p className="text-sm text-foreground/70">Select “Find my Pages” to list the Pages available to your Meta account.</p>
      ) : available.length === 0 ? (
        <Empty title="No Pages found.">Your Meta account doesn&apos;t manage any Facebook Pages, or didn&apos;t grant access to them. Reconnect Meta and select the Pages to share.</Empty>
      ) : (
        <ul className="divide-y divide-border/60">
          {available.map((p) => (
            <li key={p.page_id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="font-medium text-foreground truncate">{p.name ?? "Unnamed Page"}</p>
                <p className="text-xs text-foreground/65">Page ID {p.page_id}</p>
                {!p.can_retrieve_leads && p.state !== "unavailable" && (
                  <p className="mt-1 text-xs text-amber-800 dark:text-amber-300">Your Meta role on this Page can&apos;t access leads (advertiser access is required).</p>
                )}
              </div>
              {p.state === "connected" ? (
                <Pill tone="ok">Connected</Pill>
              ) : p.state === "unavailable" ? (
                <Pill tone="neutral">Connected to another account</Pill>
              ) : (
                <Button onClick={() => connect(p)} disabled={!p.can_retrieve_leads} busy={busy === p.page_id}>
                  {p.state === "owned_disconnected" ? "Reconnect Page" : "Connect Page"}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {flash && <div className="mt-4"><Notice tone={flash.tone} onDismiss={() => setFlash(null)}>{flash.text}</Notice></div>}
    </Card>
  );
}
