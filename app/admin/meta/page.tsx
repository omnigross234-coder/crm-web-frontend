"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { FaFacebook } from "react-icons/fa";
import Layout from "@/components/Layout";
import ConfirmDialog from "@/components/ConfirmDialog";
import { api, ApiResponse, Client } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatDateTime, metaApi, toMetaError, type MetaConnection, type MetaMetrics, type MetaUiError } from "@/lib/meta";
import { Button, Card, ConnectionStatusPill, Empty, ErrorPanel, Field, inputClass, Loading, Notice, Tabs } from "@/components/meta/MetaUi";
import MetaHealthPanel, { type HealthTarget } from "@/components/meta/MetaHealthPanel";
import MetaPagesPanel from "@/components/meta/MetaPagesPanel";
import MetaSyncPanel from "@/components/meta/MetaSyncPanel";
import MetaRecoveryPanel from "@/components/meta/MetaRecoveryPanel";
import MetaEventsPanel from "@/components/meta/MetaEventsPanel";

type Tab = "health" | "pages" | "sync" | "recovery" | "events";

/**
 * Super Admin: platform-wide Meta health and recovery. The account filter
 * is only a backend-supported `client_id` filter; ownership of every record
 * is still decided (and re-checked) by the backend.
 */
export default function AdminMetaPage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const allowed = user?.role === "super_admin";

  useEffect(() => {
    if (authLoading || !user) return;
    if (user.role === "client_admin") router.replace("/meta");
    else if (user.role !== "super_admin") router.replace("/dashboard");
  }, [authLoading, user, router]);

  return <Layout>{allowed ? <SuperAdminMeta /> : <Loading label="Checking access…" />}</Layout>;
}

function SuperAdminMeta() {
  const [tab, setTab] = useState<Tab>("health");
  const [clients, setClients] = useState<Client[]>([]);
  const [clientId, setClientId] = useState<number | null>(null);
  const [metrics, setMetrics] = useState<MetaMetrics | null>(null);
  const [metricsError, setMetricsError] = useState<MetaUiError | null>(null);

  useEffect(() => {
    // Same tenant list the Lead Import page uses; names only for display.
    api.get<ApiResponse<Client[]>>("/clients").then((r) => setClients(r.data)).catch(() => setClients([]));
  }, []);

  const loadMetrics = useCallback(() => {
    setMetricsError(null);
    return metaApi.platformHealth().then((r) => setMetrics(r.data)).catch((e) => setMetricsError(toMetaError(e)));
  }, []);
  useEffect(() => { loadMetrics(); }, [loadMetrics]);

  const tenantNames = useMemo(() => Object.fromEntries(clients.map((c) => [c.id, c.name])), [clients]);
  const filtered = tab === "pages" || tab === "sync" || tab === "recovery";

  if (metricsError?.kind === "website_required" || metricsError?.kind === "forbidden") {
    return <Shell><Card title="Meta Lead Ads"><ErrorPanel error={metricsError} /></Card></Shell>;
  }

  return (
    <Shell>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <Tabs
          label="Meta administration sections"
          value={tab}
          onChange={setTab}
          tabs={[
            { id: "health", label: "Health" },
            { id: "pages", label: "Pages & connections", badge: (metrics?.pages.needs_reauth ?? 0) + (metrics?.pages.connected_unhealthy_subscription ?? 0) },
            { id: "sync", label: "Syncs", badge: (metrics?.sync_runs.failed ?? 0) + (metrics?.sync_runs.paused ?? 0) },
            { id: "recovery", label: "Lead recovery", badge: (metrics?.submissions.quarantined ?? 0) + (metrics?.submissions.dead_letter ?? 0) },
            { id: "events", label: "Webhook events", badge: metrics?.webhook_events?.dead_letter },
          ]}
        />
        {filtered && (
          <div className="w-full sm:w-72">
            <Field label="Account">
              <select
                className={inputClass}
                value={clientId ?? ""}
                onChange={(e) => setClientId(e.target.value === "" ? null : Number(e.target.value))}
                aria-label="Filter by account"
              >
                <option value="">All accounts</option>
                {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </Field>
          </div>
        )}
      </div>

      {/* Re-keyed on the filter: changing account reloads every panel's data. */}
      <div className="mt-5" role="tabpanel" key={`${tab}-${clientId ?? "all"}`}>
        {tab === "health" && (
          <MetaHealthPanel scope="platform" metrics={metrics} error={metricsError} onRefresh={loadMetrics} onNavigate={(t: HealthTarget) => setTab(t)} />
        )}
        {tab === "pages" && (
          <div className="space-y-5">
            <ConnectionsCard clientId={clientId} tenantNames={tenantNames} />
            <MetaPagesPanel scope="platform" clientId={clientId} tenantNames={tenantNames} onChanged={loadMetrics} />
          </div>
        )}
        {tab === "sync" && <MetaSyncPanel scope="platform" clientId={clientId} tenantNames={tenantNames} />}
        {tab === "recovery" && <MetaRecoveryPanel scope="platform" clientId={clientId} tenantNames={tenantNames} counts={clientId === null ? metrics?.submissions : undefined} onChanged={loadMetrics} />}
        {tab === "events" && <MetaEventsPanel onChanged={loadMetrics} />}
      </div>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-[1600px] mx-auto">
      <div className="mb-6">
        <h1 className="text-2xl sm:text-3xl font-bold text-foreground tracking-tight flex items-center gap-2.5">
          <FaFacebook className="w-6 h-6 text-primary" aria-hidden="true" />
          Meta Lead Ads
        </h1>
        <p className="mt-1 text-sm text-foreground/70">Platform health, Pages, syncs and recovery across all accounts. Page ownership can&apos;t be changed here.</p>
      </div>
      {children}
    </div>
  );
}

function ConnectionsCard({ clientId, tenantNames }: { clientId: number | null; tenantNames: Record<number, string> }) {
  const [list, setList] = useState<MetaConnection[] | null>(null);
  const [error, setError] = useState<MetaUiError | null>(null);
  const [confirm, setConfirm] = useState<MetaConnection | null>(null);
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  const load = useCallback(() => {
    setError(null);
    metaApi.connections("platform", clientId).then(setList).catch((e) => setError(toMetaError(e)));
  }, [clientId]);
  useEffect(load, [load]);

  async function disconnect(c: MetaConnection) {
    setBusy(true);
    try {
      const res = await metaApi.disconnectConnection("platform", c.id);
      setList((prev) => prev?.map((x) => (x.id === c.id ? res.data : x)) ?? prev);
      setFlash({ tone: "success", text: "Connection disconnected. Its account's Pages keep their own access." });
    } catch (e) {
      setFlash({ tone: "error", text: toMetaError(e).message });
    } finally {
      setBusy(false);
      setConfirm(null);
    }
  }

  return (
    <Card title="Meta connections" description="One per account; only that account's Client Admin can connect or reconnect Meta." actions={<Button variant="secondary" onClick={load}>Refresh</Button>}>
      {flash && <div className="mb-4"><Notice tone={flash.tone} onDismiss={() => setFlash(null)}>{flash.text}</Notice></div>}
      {error ? (
        <ErrorPanel error={error} onRetry={load} />
      ) : list === null ? (
        <Loading label="Loading connections…" />
      ) : list.length === 0 ? (
        <Empty title="No Meta connections." />
      ) : (
        <ul className="divide-y divide-border/60">
          {list.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-foreground">
                  {c.client_id !== undefined ? tenantNames[c.client_id] ?? `Account #${c.client_id}` : "Account"}
                  <span className="ml-2 font-normal text-foreground/70">{c.meta_user_name ?? "Meta account"}</span>
                </p>
                <p className="text-xs text-foreground/65">Connected {formatDateTime(c.connected_at)} · Access expires {c.token_expires_at ? formatDateTime(c.token_expires_at) : "never"}</p>
              </div>
              <div className="flex items-center gap-2">
                <ConnectionStatusPill status={c.status} />
                {c.status !== "disconnected" && <Button variant="secondary" onClick={() => setConfirm(c)}>Disconnect</Button>}
              </div>
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog
        open={confirm !== null}
        title="Disconnect this Meta connection?"
        message={"The account's Meta user access is removed; its connected Pages keep their own access and keep delivering leads. Only the account's Client Admin can reconnect.\n\nThis action is audited."}
        confirmLabel="Disconnect"
        destructive
        busy={busy}
        onConfirm={() => confirm && disconnect(confirm)}
        onCancel={() => setConfirm(null)}
      />
    </Card>
  );
}
