"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FaFacebook } from "react-icons/fa";
import Layout from "@/components/Layout";
import ConfirmDialog from "@/components/ConfirmDialog";
import { useAuth } from "@/lib/auth";
import {
  formatDateTime,
  metaApi,
  oauthReasonMessage,
  toMetaError,
  type MetaConnection,
  type MetaMetrics,
  type MetaUiError,
} from "@/lib/meta";
import { Button, Card, ConnectionStatusPill, ErrorPanel, Loading, Notice, Tabs } from "@/components/meta/MetaUi";
import MetaHealthPanel, { type HealthTarget } from "@/components/meta/MetaHealthPanel";
import MetaPagesPanel from "@/components/meta/MetaPagesPanel";
import MetaSyncPanel from "@/components/meta/MetaSyncPanel";
import MetaRecoveryPanel from "@/components/meta/MetaRecoveryPanel";

type Tab = "overview" | "pages" | "sync" | "recovery";

/**
 * Client Admin: the tenant's own Meta Lead Ads integration. The backend
 * derives the tenant from the signed-in website session; nothing here sends
 * or chooses a tenant.
 */
export default function MetaPage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const allowed = user?.role === "client_admin";

  useEffect(() => {
    if (authLoading || !user) return;
    if (user.role === "super_admin") router.replace("/admin/meta");
    else if (user.role !== "client_admin") router.replace("/dashboard");
  }, [authLoading, user, router]);

  return <Layout>{allowed ? <ClientAdminMeta /> : <Loading label="Checking access…" />}</Layout>;
}

/** Only https Meta dialog URLs are followed (never an arbitrary redirect). */
function isMetaDialogUrl(value: string): boolean {
  try {
    const u = new URL(value);
    return u.protocol === "https:" && (u.hostname === "facebook.com" || u.hostname.endsWith(".facebook.com"));
  } catch {
    return false;
  }
}

function ClientAdminMeta() {
  const [tab, setTab] = useState<Tab>("overview");
  const [connections, setConnections] = useState<MetaConnection[] | null>(null);
  const [connError, setConnError] = useState<MetaUiError | null>(null);
  const [metrics, setMetrics] = useState<MetaMetrics | null>(null);
  const [metricsError, setMetricsError] = useState<MetaUiError | null>(null);
  const [oauthNotice, setOauthNotice] = useState<{ tone: "success" | "error" | "info"; text: string } | null>(null);
  const [starting, setStarting] = useState(false);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const oauthHandled = useRef(false);

  const loadConnections = useCallback(() => {
    setConnError(null);
    return metaApi.connections("tenant").then(setConnections).catch((e) => setConnError(toMetaError(e)));
  }, []);
  const loadMetrics = useCallback(() => {
    setMetricsError(null);
    return metaApi.tenantSummary().then((r) => setMetrics(r.data)).catch((e) => setMetricsError(toMetaError(e)));
  }, []);
  const refreshAll = useCallback(() => { loadConnections(); loadMetrics(); }, [loadConnections, loadMetrics]);

  // OAuth return: the backend redirects here with a URL *fragment* (never
  // sent to any server). Read it once, remove it from the address bar and
  // history immediately, then exchange it via the authenticated API.
  useEffect(() => {
    if (oauthHandled.current) return;
    oauthHandled.current = true;
    const hash = typeof window !== "undefined" ? window.location.hash.replace(/^#/, "") : "";
    const params = new URLSearchParams(hash);
    const outcome = params.get("meta_oauth");
    if (outcome) {
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
    }
    if (outcome === "authorized") {
      const attempt = params.get("attempt") ?? "";
      const completion = params.get("completion") ?? "";
      setOauthNotice({ tone: "info", text: "Finishing the Meta connection…" });
      metaApi
        .oauthComplete(attempt, completion)
        .then(() => {
          setOauthNotice({ tone: "success", text: "Meta connected. Next, connect the Facebook Pages whose leads you want." });
          setTab("pages");
        })
        .catch((e) => setOauthNotice({ tone: "error", text: toMetaError(e).message }))
        .finally(refreshAll);
      return;
    }
    if (outcome === "error") setOauthNotice({ tone: "error", text: oauthReasonMessage(params.get("reason")) });
    refreshAll();
  }, [refreshAll]);

  async function startOAuth() {
    setStarting(true);
    setOauthNotice(null);
    try {
      const { authorization_url } = (await metaApi.oauthStart()).data;
      if (!isMetaDialogUrl(authorization_url)) throw new Error("unexpected authorization URL");
      window.location.assign(authorization_url);
    } catch (e) {
      setOauthNotice({ tone: "error", text: toMetaError(e).kind === "network" ? "Couldn't start the Meta connection. Please try again." : toMetaError(e).message });
      setStarting(false);
    }
  }

  const active = connections?.find((c) => c.status !== "disconnected") ?? null;

  async function disconnect() {
    if (!active) return;
    setDisconnecting(true);
    try {
      await metaApi.disconnectConnection("tenant", active.id);
      setOauthNotice({ tone: "success", text: "Meta disconnected. Connected Pages keep delivering leads with their own access." });
      refreshAll();
    } catch (e) {
      setOauthNotice({ tone: "error", text: toMetaError(e).message });
    } finally {
      setDisconnecting(false);
      setConfirmDisconnect(false);
    }
  }

  // A non-website session can't use any Meta API: show only that.
  if (connError?.kind === "website_required" || connError?.kind === "forbidden") {
    return (
      <Shell>
        <Card title="Meta Lead Ads"><ErrorPanel error={connError} /></Card>
      </Shell>
    );
  }

  const attention = (metrics?.submissions.quarantined ?? 0) + (metrics?.submissions.dead_letter ?? 0);

  return (
    <Shell>
      {oauthNotice && <div className="mb-5"><Notice tone={oauthNotice.tone} onDismiss={() => setOauthNotice(null)}>{oauthNotice.text}</Notice></div>}
      <Tabs
        label="Meta Lead Ads sections"
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "overview", label: "Overview" },
          { id: "pages", label: "Pages & forms", badge: (metrics?.pages.needs_reauth ?? 0) + (metrics?.pages.connected_unhealthy_subscription ?? 0) },
          { id: "sync", label: "Import past leads", badge: (metrics?.sync_runs.paused ?? 0) + (metrics?.sync_runs.failed ?? 0) },
          { id: "recovery", label: "Lead recovery", badge: attention },
        ]}
      />
      <div className="mt-5" role="tabpanel">
        {tab === "overview" && (
          <div className="space-y-5">
            <ConnectionCard
              connections={connections}
              error={connError}
              active={active}
              starting={starting}
              onConnect={startOAuth}
              onDisconnect={() => setConfirmDisconnect(true)}
              onRetry={loadConnections}
            />
            <MetaHealthPanel scope="tenant" metrics={metrics} error={metricsError} onRefresh={loadMetrics} onNavigate={(t: HealthTarget) => setTab(t === "events" ? "recovery" : t)} />
          </div>
        )}
        {tab === "pages" && <MetaPagesPanel scope="tenant" connection={active} onChanged={loadMetrics} />}
        {tab === "sync" && <MetaSyncPanel scope="tenant" />}
        {tab === "recovery" && <MetaRecoveryPanel scope="tenant" counts={metrics?.submissions} onChanged={loadMetrics} />}
      </div>

      <ConfirmDialog
        open={confirmDisconnect}
        title="Disconnect Meta?"
        message={"Your connected Facebook Pages keep their own access and keep delivering leads. To stop leads from a Page, disconnect that Page instead.\n\nReconnect Meta later to add Pages or renew access."}
        confirmLabel="Disconnect Meta"
        destructive
        busy={disconnecting}
        onConfirm={disconnect}
        onCancel={() => setConfirmDisconnect(false)}
      />
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-[1400px] mx-auto">
      <div className="mb-6">
        <h1 className="text-2xl sm:text-3xl font-bold text-foreground tracking-tight flex items-center gap-2.5">
          <FaFacebook className="w-6 h-6 text-primary" aria-hidden="true" />
          Meta Lead Ads
        </h1>
        <p className="mt-1 text-sm text-foreground/70">Bring leads from your Facebook and Instagram Lead Ads into the CRM automatically.</p>
      </div>
      {children}
    </div>
  );
}

function ConnectionCard({
  connections,
  error,
  active,
  starting,
  onConnect,
  onDisconnect,
  onRetry,
}: {
  connections: MetaConnection[] | null;
  error: MetaUiError | null;
  active: MetaConnection | null;
  starting: boolean;
  onConnect: () => void;
  onDisconnect: () => void;
  onRetry: () => void;
}) {
  if (error) return <Card title="Meta connection"><ErrorPanel error={error} onRetry={onRetry} /></Card>;
  if (connections === null) return <Card title="Meta connection"><Loading label="Loading Meta connection…" /></Card>;

  if (!active) {
    return (
      <Card title="Meta connection">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="max-w-xl">
            <p className="text-sm font-semibold text-foreground">Meta isn&apos;t connected.</p>
            <p className="mt-1 text-sm text-foreground/70">
              Connecting lets you choose Facebook Pages whose Lead Ads deliver leads straight into this CRM, and import leads that arrived earlier.
              You&apos;ll sign in with Meta and approve access; the CRM never sees your Facebook password.
            </p>
          </div>
          <Button onClick={onConnect} busy={starting}>Connect Meta</Button>
        </div>
      </Card>
    );
  }

  return (
    <Card
      title="Meta connection"
      actions={
        <>
          <Button variant={active.needs_reconnect ? "primary" : "secondary"} onClick={onConnect} busy={starting}>Reconnect Meta</Button>
          <Button variant="secondary" onClick={onDisconnect}>Disconnect</Button>
        </>
      }
    >
      {active.needs_reconnect && (
        <div className="mb-4"><Notice tone="warning">Meta access needs renewing. Reconnect Meta to find and connect Pages. Connected Pages keep their own access: leads keep arriving and Import past leads keeps working.</Notice></div>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-sm font-semibold text-foreground">{active.meta_user_name ?? "Meta account"}</span>
        <ConnectionStatusPill status={active.status} />
      </div>
      <dl className="mt-4 grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-2 lg:grid-cols-3">
        <Item label="Connected">{formatDateTime(active.connected_at)}</Item>
        <Item label="Access expires">{active.token_expires_at ? formatDateTime(active.token_expires_at) : "Doesn't expire"}</Item>
        <Item label="Data access expires">{formatDateTime(active.data_access_expires_at)}</Item>
        <Item label="Last checked">{formatDateTime(active.last_validated_at)}</Item>
        <Item label="Last successful Meta call">{formatDateTime(active.last_successful_api_call_at)}</Item>
        <Item label="Permissions granted">{active.granted_scopes.length > 0 ? active.granted_scopes.join(", ") : "—"}</Item>
      </dl>
    </Card>
  );
}

function Item({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs font-bold uppercase tracking-wider text-foreground/65">{label}</dt>
      <dd className="mt-0.5 text-foreground/90 break-words">{children}</dd>
    </div>
  );
}
