// How to run (no npm dependencies; needs Chrome + Node 24+):
//   1. npx next dev -p 3000            (in C:\Project\crm-web)
//   2. node tests/meta-ui.cdp.mjs [testNamePrefix]
//   Optional: SHOTS=<dir> to keep screenshots. All /api/* calls are mocked;
//   facebook.com navigations are stubbed. Never point this at production.

// Phase 9 Meta UI tests: real headless Chrome via the DevTools Protocol
// against `next dev` (http://localhost:3000). Every /api/* request is
// answered by mocks (Fetch domain); any facebook.com navigation is stubbed.
// No backend, no real Meta, no customer data.
//
// usage: node meta-ui-test.mjs [testNamePrefix]

import { spawn } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const APP = "http://localhost:3000";
const PORT = 9333;
const ONLY = process.argv[2] ?? "";

// ── Canaries: present in mocked responses; must NEVER reach the DOM/storage ──
const CANARY = {
  userToken: "EAA-CANARY-USER-TOKEN",
  pageToken: "EAA-CANARY-PAGE-TOKEN",
  payload: "PAYLOAD-CANARY-RAW",
  fieldData: "canary-pii@example.com",
  phone: "9876500000",
  graph: "(#100) GRAPH-CANARY raw error",
  sql: "SQLSTATE-CANARY stack trace",
  otherTenant: "OTHER-TENANT-CANARY",
  appSecret: "APP-SECRET-CANARY",
};

// ── Fixtures ────────────────────────────────────────────────────────────────
const iso = (d) => new Date(d).toISOString();
const user = (role, client_id = role === "super_admin" ? null : 5) => ({ id: 1, name: `Test ${role}`, email: "t@example.com", role, client_id, phone: null, status: "active" });
const conn = (o = {}) => ({
  id: 11, meta_user_id: "MUID1", meta_user_name: "Asha Marketing", status: "connected", needs_reconnect: false,
  granted_scopes: ["pages_show_list", "leads_retrieval"], token_expires_at: iso("2026-12-01"), data_access_expires_at: iso("2027-01-01"),
  connected_at: iso("2026-10-01"), last_validated_at: iso("2026-10-07"), last_successful_api_call_at: iso("2026-10-07"),
  last_error: null, disconnected_at: null, user_access_token: CANARY.userToken, app_secret: CANARY.appSecret, ...o,
});
const page = (o = {}) => ({
  id: 21, page_id: "111222", name: "Kitchen Page", meta_connection_id: 11, status: "connected", subscription_status: "subscribed",
  subscribed_fields: ["leadgen"], subscription_attempted_at: null, subscribed_at: iso("2026-10-01"), subscription_verified_at: iso("2026-10-07"),
  subscription_error: null, connected_at: iso("2026-10-01"), disconnected_at: null, last_webhook_at: iso("2026-10-07"), last_lead_at: iso("2026-10-07"),
  last_successful_api_call_at: null, last_error: null, page_access_token: CANARY.pageToken, ...o,
});
const form = (o = {}) => ({ id: 31, form_id: "9001", name: "Spring Offer", meta_page_id: 21, import_enabled: true, last_seen_at: iso("2026-10-06"), ...o });
const run = (o = {}) => ({
  id: 41, meta_page_id: 21, meta_form_id: 31, type: "historical", status: "running", range_from: iso("2026-09-01T00:00:00+05:30"), range_to: iso("2026-09-30T23:59:59+05:30"),
  checkpoint_at: iso("2026-09-10T00:00:00+05:30"), resume_from: null,
  counts: { fetched: 120, imported: 90, linked: 20, duplicate: 7, quarantined: 3, failed_attempts: 0 },
  limits: { max_leads: 5000, graph_requests_used: 12, max_graph_requests: 500 }, attempts: 1, next_attempt_at: null, last_error: null,
  requested_by: 1, started_at: iso("2026-10-08T09:00:00Z"), completed_at: null, cancelled_at: null, created_at: iso("2026-10-08T09:00:00Z"), cursor: "CURSOR-CANARY", ...o,
});
const sub = (o = {}) => ({
  id: 51, leadgen_id: "LG-777", page_id: "111222", form_id: "9001", ad_id: "AD1", adset_id: null, channel: "webhook", status: "quarantined",
  quarantine_reason: "contact_conflict", last_error: { category: "data", code: "contact_conflict", at: null }, detail: null, attempts: 1, next_attempt_at: null,
  lead_id: null, meta_sync_run_id: null, delivery_count: 1, meta_created_at: iso("2026-10-05"), processed_at: iso("2026-10-05"), answers_purged: false, created_at: iso("2026-10-05"),
  field_data: { email: [CANARY.fieldData], phone_number: [CANARY.phone] }, payload: CANARY.payload, last_error_message: CANARY.graph, ...o,
});
const evt = (o = {}) => ({
  id: 61, payload_sha256: "abc123", object: "page", entry_count: 1, delivery_count: 1, status: "dead_letter", quarantine_reason: null, recovery_policy: null,
  unresolved_leads: 1, last_error: { category: "temporary", code: "graph_2", at: null }, attempts: 8, next_attempt_at: null, received_at: iso("2026-10-06"),
  processed_at: null, payload_purged: false, payload: { entry: [{ id: CANARY.payload }] }, ...o,
});
const metrics = (o = {}) => ({
  submissions: { quarantined: 2, dead_letter: 1, retrying: 0, quarantined_24h: 1 },
  sync_runs: { pending: 0, active: 1, paused: 1, failed: 0, failed_24h: 0, gaps: [{ sync_run_id: 40, status: "paused", uncovered_from: iso("2026-08-15"), uncovered_to: iso("2026-08-31"), reason: "lead_limit" }] },
  pages: { needs_reauth: 0, connected_unhealthy_subscription: 0 }, ...o,
});
const platformMetrics = () => ({
  ...metrics(),
  webhook_events: { pending: 0, processing: 0, retrying: 1, quarantined: 2, dead_letter: 3, dead_letter_24h: 1, backlog_older_than_15m: 4 },
  expired_leases: { events: 0, sync_runs: 0, submissions: 0 },
});
const ok = (data, extra = {}) => ({ status: 200, body: { success: true, message: "ok", data, ...extra } });
const paged = (data) => ({ status: 200, body: { success: true, data, meta: { current_page: 1, per_page: 25, total: data.length, last_page: 1 } } });
const err = (status, code, message, data = null) => ({ status, body: { success: false, ...(code ? { code } : {}), message, data } });

// ── Mock router ────────────────────────────────────────────────────────────
let S; // current scenario state
let REQUESTS = [];

function baseState(role = "client_admin") {
  return {
    me: user(role),
    connections: [conn()],
    pages: [page()],
    forms: { 21: [form()] },
    runs: [run({ status: "completed", completed_at: iso("2026-10-08T09:30:00Z"), checkpoint_at: iso("2026-10-01T00:00:00+05:30") })],
    subs: { quarantined: [sub()], dead_letter: [sub({ id: 52, status: "dead_letter", quarantine_reason: null })], retrying: [], imported: [], linked_existing: [] },
    events: [evt()],
    clients: [{ id: 5, name: "Narayani Kitchen", slug: "nk", status: "active", users_count: 2, leads_count: 10 }, { id: 6, name: "Second Tenant", slug: "st", status: "active", users_count: 1, leads_count: 3 }],
    over: {}, // "METHOD /path" -> response or function
  };
}

function route(method, url, body) {
  const u = new URL(url);
  const p = u.pathname.replace(/^\/api/, "");
  const key = `${method} ${p}`;
  const o = S.over[key];
  if (o) return typeof o === "function" ? o(u, body) : o;

  if (key === "GET /auth/me") return ok(S.me);
  if (key === "POST /auth/logout") return ok(null);
  if (key === "GET /clients") return ok(S.clients);

  // tenant
  if (key === "GET /meta/connections") return ok(S.connections);
  if (key === "GET /meta/pages") return ok(S.pages);
  if (key === "GET /meta/recovery/summary") return ok(metrics());
  if (key === "GET /meta/sync-runs" || key === "GET /admin/meta/sync-runs") return paged(S.runs);
  let m;
  if ((m = p.match(/^\/(?:admin\/)?meta\/pages\/(\d+)\/forms$/)) && method === "GET") return ok(S.forms[m[1]] ?? []);
  if (key === "GET /meta/submissions" || key === "GET /admin/meta/submissions") return paged(S.subs[u.searchParams.get("status")] ?? []);
  if ((m = p.match(/^\/(?:admin\/)?meta\/submissions\/(\d+)\/replay$/))) {
    const s = Object.values(S.subs).flat().find((x) => String(x.id) === m[1]);
    return s ? ok({ ...s, status: "retrying", quarantine_reason: null, last_error: { category: null, code: "replay_requested", at: null } }) : err(404, null, "Not found.");
  }
  if ((m = p.match(/^\/(?:admin\/)?meta\/sync-runs\/(\d+)\/resume$/))) return ok({ ...S.runs.find((r) => String(r.id) === m[1]), status: "queued", last_error: null });
  if ((m = p.match(/^\/(?:admin\/)?meta\/sync-runs\/(\d+)\/cancel$/))) return ok({ ...S.runs.find((r) => String(r.id) === m[1]), status: "cancelled" });
  if (key === "POST /meta/sync-runs" || key === "POST /admin/meta/sync-runs") return { status: 201, body: { success: true, data: run({ id: 99, status: "queued", checkpoint_at: null, counts: { fetched: 0, imported: 0, linked: 0, duplicate: 0, quarantined: 0, failed_attempts: 0 } }) } };
  if ((m = p.match(/^\/(?:admin\/)?meta\/pages\/(\d+)\/(disconnect|subscribe|verify-subscription)$/))) {
    const pg = S.pages.find((x) => String(x.id) === m[1]);
    const next = m[2] === "disconnect" ? { status: "disconnected", subscription_status: "unsubscribed" } : m[2] === "subscribe" ? { subscription_status: "subscribed" } : {};
    return ok({ ...pg, ...next });
  }
  if ((m = p.match(/^\/meta\/connections\/(\d+)\/available-pages$/))) return ok(S.available ?? []);
  if ((m = p.match(/^\/meta\/connections\/(\d+)\/pages$/))) return ok(page({ id: 22, page_id: body?.page_id ?? "x", name: "New Page" }));
  if ((m = p.match(/^\/meta\/connections\/(\d+)$/)) && method === "DELETE") return ok(conn({ status: "disconnected" }));
  if (key === "POST /meta/oauth/start") return ok({ authorization_url: S.authUrl ?? "https://www.facebook.com/v26.0/dialog/oauth?client_id=1&state=s", expires_at: iso("2026-10-08T12:00:00Z") });
  if (key === "POST /meta/oauth/complete") return ok(conn());

  // platform
  if (key === "GET /admin/meta/health") return ok(platformMetrics());
  if (key === "POST /admin/meta/health/reconcile") return ok({ pages_checked: 3, needs_reauth: 1, unsubscribed: 0, repaired: 0, connections_expired: 0 });
  if (key === "GET /admin/meta/connections") return paged(S.connections.map((c) => ({ ...c, client_id: 5 })));
  if (key === "GET /admin/meta/pages") return paged(S.pages.map((x) => ({ ...x, client_id: 5 })));
  if (key === "GET /admin/meta/events") return paged(S.events);
  if ((m = p.match(/^\/admin\/meta\/events\/(\d+)\/replay$/))) return ok({ ...S.events.find((e) => String(e.id) === m[1]), status: "retrying" });

  // anything else the shell may call (dashboard etc.)
  return ok([]);
}

// ── CDP plumbing ───────────────────────────────────────────────────────────
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ws, msgId = 0;
const pending = new Map();
const listeners = [];

function send(method, params = {}) {
  const id = ++msgId;
  ws.send(JSON.stringify({ id, method, params }));
  return new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
}

async function startChrome() {
  const dir = mkdtempSync(join(tmpdir(), "metaui-"));
  const proc = spawn(CHROME, ["--headless=new", "--disable-gpu", "--no-sandbox", `--remote-debugging-port=${PORT}`, `--user-data-dir=${dir}`, "about:blank"], { stdio: "ignore" });
  for (let i = 0; i < 50; i++) {
    try { await fetch(`http://127.0.0.1:${PORT}/json/version`); break; } catch { await sleep(200); }
  }
  const tab = await (await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: "PUT" })).json();
  ws = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener("open", r));
  ws.addEventListener("message", async (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message)); else resolve(msg.result);
    } else if (msg.method) listeners.forEach((l) => l(msg));
  });
  return { proc, dir };
}

const consoleErrors = [];
async function setupDomains(width = 1280, height = 900, mobile = false) {
  await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile });
  await send("Page.enable");
  await send("Runtime.enable");
  await send("Fetch.enable", { patterns: [{ urlPattern: "*crm.test/api/*", requestStage: "Request" }, { urlPattern: "*facebook.com*", requestStage: "Request" }, { urlPattern: "*evil.example*", requestStage: "Request" }] });
}

listeners.push(async (msg) => {
  if (msg.method === "Runtime.exceptionThrown") consoleErrors.push(msg.params.exceptionDetails?.exception?.description ?? msg.params.exceptionDetails?.text);
  if (msg.method === "Runtime.consoleAPICalled" && msg.params.type === "error") consoleErrors.push(msg.params.args.map((a) => a.value ?? a.description).join(" "));
  if (msg.method !== "Fetch.requestPaused") return;
  const { requestId, request } = msg.params;
  const cors = [
    { name: "Access-Control-Allow-Origin", value: APP },
    { name: "Access-Control-Allow-Headers", value: "Authorization, Content-Type, Accept" },
    { name: "Access-Control-Allow-Methods", value: "GET, POST, PUT, PATCH, DELETE, OPTIONS" },
  ];
  if (/facebook\.com|evil\.example/.test(request.url)) {
    REQUESTS.push({ method: request.method, url: request.url, nav: true });
    const html = "<html><body>STUB-META-DIALOG</body></html>";
    await send("Fetch.fulfillRequest", { requestId, responseCode: 200, responseHeaders: [{ name: "Content-Type", value: "text/html" }], body: Buffer.from(html).toString("base64") });
    return;
  }
  if (request.method === "OPTIONS") {
    await send("Fetch.fulfillRequest", { requestId, responseCode: 204, responseHeaders: cors });
    return;
  }
  let body = null;
  try { body = request.postData ? JSON.parse(request.postData) : null; } catch { body = request.postData; }
  REQUESTS.push({ method: request.method, url: request.url, body, auth: request.headers.Authorization ?? request.headers.authorization ?? null });
  const res = route(request.method, request.url, body);
  await send("Fetch.fulfillRequest", {
    requestId, responseCode: res.status,
    responseHeaders: [...cors, { name: "Content-Type", value: "application/json" }],
    body: Buffer.from(JSON.stringify(res.body)).toString("base64"),
  });
});

async function evaluate(expr) {
  const r = await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error("eval failed: " + (r.exceptionDetails.exception?.description ?? r.exceptionDetails.text) + " :: " + expr.slice(0, 120));
  return r.result.value;
}
async function goto(path) {
  await send("Page.navigate", { url: APP + path });
  await waitFor(`document.readyState === "complete"`, 60000);
}
async function waitFor(expr, timeout = 15000, label = expr) {
  const end = Date.now() + timeout;
  let last;
  while (Date.now() < end) {
    try { last = await evaluate(`(() => { try { return !!(${expr}); } catch (e) { return false; } })()`); if (last) return true; } catch {}
    await sleep(150);
  }
  throw new Error(`timeout waiting for: ${label}`);
}
const text = () => evaluate("document.body.textContent");
const html = () => evaluate("document.documentElement.outerHTML");
const hasText = (t) => waitFor(`document.body.textContent.includes(${JSON.stringify(t)})`, 15000, `text "${t}"`);
const lacksText = async (t) => { if ((await text()).includes(t)) throw new Error(`unexpected text "${t}"`); };
async function click(label, scope = "button") {
  let okc = false;
  for (let i = 0; i < 67 && !okc; i++) { if (i) await sleep(150); okc = await evaluate(`(() => { const el = [...document.querySelectorAll(${JSON.stringify(scope)})].find(b => { const t = b.textContent.trim(); const L = ${JSON.stringify(label)}; return !b.disabled && (t === L || (t.startsWith(L) && t.endsWith("need attention") && !isNaN(parseInt(t.slice(L.length), 10)))); }); if (!el) return false; el.click(); return true; })()`); }
  if (!okc) throw new Error(`no enabled ${scope} "${label}"`);
}
async function hasButton(label) {
  return evaluate(`[...document.querySelectorAll("button")].some(b => b.innerText.trim() === ${JSON.stringify(label)})`);
}
async function setValue(selector, value, event = "change") {
  const done = await evaluate(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return false;
    const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value").set.call(el, ${JSON.stringify(value)});
    el.dispatchEvent(new Event(${JSON.stringify(event)}, { bubbles: true })); return true; })()`);
  if (!done) throw new Error(`no element ${selector}`);
}
const calls = (re, method) => REQUESTS.filter((r) => re.test(r.url) && (!method || r.method === method));

async function login(role, path, state) {
  S = state ?? baseState(role);
  if (role) S.me = user(role);
  REQUESTS = [];
  await send("Page.navigate", { url: APP + "/favicon.ico" });
  await waitFor(`document.readyState === "complete"`, 30000);
  await evaluate(`localStorage.clear(); sessionStorage.clear(); localStorage.setItem("crm_token", "website-test-token"); true`);
  REQUESTS = [];
  await goto(path);
}

function assert(cond, message) { if (!cond) throw new Error("assertion failed: " + message); }

async function assertNoCanaries(where) {
  const dom = await html();
  const storage = await evaluate(`JSON.stringify({ ls: Object.entries(localStorage), ss: Object.entries(sessionStorage), cookie: document.cookie, url: location.href })`);
  for (const [k, v] of Object.entries(CANARY)) {
    assert(!dom.includes(v), `${where}: canary ${k} rendered in DOM`);
    assert(!storage.includes(v), `${where}: canary ${k} persisted client-side`);
  }
  assert(!dom.includes("CURSOR-CANARY"), `${where}: sync cursor rendered`);
}

// ── Tests ──────────────────────────────────────────────────────────────────
const tests = [];
const test = (name, fn) => tests.push({ name, fn });

// Authentication / context
test("01 website Client Admin reaches Meta management", async () => {
  await login("client_admin", "/meta/");
  await hasText("Meta connection");
  await hasText("Asha Marketing");
  assert(calls(/\/meta\/connections$/).every((r) => r.auth === "Bearer website-test-token"), "bearer token sent");
  await evaluate(`[...document.querySelectorAll("nav a")].some(a => a.innerText.trim() === "Meta Lead Ads")`).then((v) => assert(v, "nav link present"));
  await assertNoCanaries("overview");
});

test("02 mobile-context token gets an access-denied state, no fallback", async () => {
  const st = baseState("client_admin");
  const deny = err(403, "website_session_required", "This action is only available when signed in on the website.");
  for (const k of ["GET /meta/connections", "GET /meta/recovery/summary", "GET /meta/pages", "GET /meta/sync-runs"]) st.over[k] = deny;
  await login(null, "/meta/", st);
  await hasText("only available in a website session");
  assert(await hasButton("Sign out"), "sign-out action offered");
  await lacksText("Connect Meta");
  const before = REQUESTS.length;
  await sleep(1500);
  assert(calls(/\/api\/meta\//).every((r) => !/client_id|context|mobile/.test(r.url)), "no spoofable context params");
  assert(REQUESTS.length === before, "no retry/fallback requests");
});

test("03 Sales user sees no Meta UI and is redirected", async () => {
  await login("sales", "/meta/");
  await waitFor(`location.pathname.startsWith("/dashboard")`, 20000, "redirect to dashboard");
  assert(!(await evaluate(`[...document.querySelectorAll("nav a")].some(a => a.innerText.includes("Meta"))`)), "no Meta nav for sales");
  assert(calls(/\/api\/(admin\/)?meta\//).length === 0, "sales triggered no Meta API calls");
});

test("03b legacy 'admin' role sees no Meta UI", async () => {
  await login("admin", "/meta/");
  await waitFor(`location.pathname.startsWith("/dashboard")`, 20000, "redirect to dashboard");
  assert(!(await evaluate(`[...document.querySelectorAll("nav a")].some(a => a.innerText.includes("Meta"))`)), "no Meta nav for admin role");
});

test("04 expired session redirects to login and clears the token", async () => {
  const st = baseState("client_admin");
  st.over["GET /meta/connections"] = err(401, null, "Unauthenticated.");
  await login(null, "/meta/", st);
  await waitFor(`location.pathname.startsWith("/login")`, 20000, "redirect to login");
  assert((await evaluate(`localStorage.getItem("crm_token")`)) === null, "token cleared");
});

// Client Admin isolation
test("05-08 own Pages/syncs/submissions; no tenant selector; never sends client_id", async () => {
  await login("client_admin", "/meta/");
  await hasText("Meta connection");
  await click("Pages & forms");
  await hasText("Kitchen Page");
  await click("Import past leads");
  await hasText("Sync history");
  await hasText("Spring Offer");
  await click("Lead recovery");
  await hasText("Phone and email match two different CRM leads");
  assert(!(await evaluate(`!!document.querySelector('select[aria-label="Filter by account"]')`)), "no tenant selector for Client Admin");
  const metaCalls = calls(/\/api\/meta\//);
  assert(metaCalls.length >= 5, "tenant endpoints used");
  assert(calls(/\/api\/admin\//).length === 0, "no platform endpoints from tenant UI");
  assert(metaCalls.every((r) => !r.url.includes("client_id") && !(r.body && typeof r.body === "object" && "client_id" in r.body)), "client_id never sent");
  await assertNoCanaries("tenant tabs");
});

test("09 another tenant's record (404) is handled safely", async () => {
  const st = baseState("client_admin");
  st.over["POST /meta/submissions/51/replay"] = err(404, null, "Not found.");
  await login(null, "/meta/", st);
  await click("Lead recovery");
  await hasText("Phone and email match");
  await click("Replay");
  await click("Replay lead");
  await hasText("no longer available, or you don't have access");
  assert(calls(/submissions\/51\/replay/).length === 1, "exactly one attempt, no alternate lookup");
});

// Page management
test("10 disconnected state", async () => {
  const st = baseState("client_admin");
  st.connections = [];
  st.pages = [];
  await login(null, "/meta/", st);
  await hasText("Meta isn't connected.");
  assert(await hasButton("Connect Meta"), "connect button");
  await click("Pages & forms");
  await hasText("Connect Meta first.");
  await hasText("No Facebook Pages connected yet.");
});

test("11 connected state", async () => {
  await login("client_admin", "/meta/");
  await hasText("Asha Marketing");
  await hasText("Connected");
  await hasText("pages_show_list, leads_retrieval");
});

test("12 needs reauth (connection and Page)", async () => {
  const st = baseState("client_admin");
  st.connections = [conn({ status: "needs_reauth", needs_reconnect: true })];
  st.pages = [page({ status: "needs_reauth" })];
  await login(null, "/meta/", st);
  await hasText("Meta access needs renewing");
  await hasText("Needs reconnecting");
  await click("Pages & forms");
  await hasText("Meta access for this Page needs renewing");
  assert(!(await evaluate(`[...document.querySelectorAll("button")].find(b => b.innerText.trim() === "Find my Pages")?.disabled === false`)), "page discovery disabled while reauth needed");
});

test("12b account needs reauth: accurate notice, Import past leads still usable", async () => {
  // The backend starts syncs with the Page's own token (MetaSyncRunService), so
  // an unhealthy account connection must not block or discourage past-lead import.
  const st = baseState("client_admin");
  st.connections = [conn({ status: "needs_reauth", needs_reconnect: true })];
  await login(null, "/meta/", st);
  await hasText("Meta access needs renewing. Reconnect Meta to find and connect Pages. Connected Pages keep their own access: leads keep arriving and Import past leads keeps working.");
  assert(!(await text()).includes("importing past leads"), "old notice wording is gone");
  await click("Import past leads");
  await waitFor(`!!document.querySelector('select[aria-label="Facebook Page"] option[value="21"]')`, 15000, "connected Page selectable");
  await setValue('select[aria-label="Facebook Page"]', "21");
  await waitFor(`[...document.querySelectorAll('select[aria-label="Lead Form"] option')].some(o => o.value === "31")`, 15000, "form selectable");
  await setValue('select[aria-label="Lead Form"]', "31");
  await setValue('input[aria-label="From date"]', "2026-09-01", "input");
  await setValue('input[aria-label="To date"]', "2026-09-03", "input");
  await click("Review sync");
  await click("Start sync");
  await hasText("Sync queued.");
  assert(calls(/\/meta\/sync-runs$/, "POST").length === 1, "sync request sent while the account connection needs reauth");
});

test("13 unhealthy subscription + explicit subscribe", async () => {
  const st = baseState("client_admin");
  st.pages = [page({ subscription_status: "unsubscribed" })];
  await login(null, "/meta/", st);
  await click("Pages & forms");
  await hasText("Not subscribed");
  await hasText("isn't receiving new leads");
  assert(calls(/subscribe$/, "POST").length === 0, "no automatic subscribe");
  await click("Subscribe to leads");
  await hasText("Lead Ads subscription is active");
  assert(calls(/\/meta\/pages\/21\/subscribe$/, "POST").length === 1, "one explicit subscribe call");
});

test("14 Page ownership conflict shows a generic message", async () => {
  const st = baseState("client_admin");
  st.available = [{ page_id: "333", name: "Contested Page", can_retrieve_leads: true, can_manage_subscription: true, state: "available" }];
  st.over["POST /meta/connections/11/pages"] = err(409, "page_already_connected", "This Facebook Page is already connected to another account.", { owner_client_id: 77, owner_name: CANARY.otherTenant });
  await login(null, "/meta/", st);
  await click("Pages & forms");
  await click("Find my Pages");
  await hasText("Contested Page");
  await click("Connect Page");
  await hasText("already connected to another account and can't be connected here");
  await hasText("Connected to another account");
  const dom = await html();
  assert(!dom.includes("owner_client_id") && !dom.includes("owner_name"), "no owner fields");
  assert(!dom.includes(CANARY.otherTenant), "no other tenant identity");
});

test("15 disconnect UX explains ownership is kept", async () => {
  await login("client_admin", "/meta/");
  await click("Pages & forms");
  await hasText("Kitchen Page");
  await click("Disconnect");
  await hasText("The Page stays assigned to this account. It does not become available to other accounts.");
  assert(calls(/disconnect$/, "POST").length === 0, "nothing sent before confirming");
  await click("Disconnect Page");
  await hasText("Page disconnected.");
  assert(calls(/\/meta\/pages\/21\/disconnect$/, "POST").length === 1, "disconnect sent once");
});

// Historical sync
async function openSyncForm() {
  await login("client_admin", "/meta/");
  await click("Import past leads");
  await hasText("Import past leads");
  await waitFor(`!!document.querySelector('select[aria-label="Facebook Page"] option[value="21"]')`, 15000, "page select");
  await setValue('select[aria-label="Facebook Page"]', "21");
  await waitFor(`[...document.querySelectorAll('select[aria-label="Lead Form"] option')].some(o => o.value === "31")`, 15000, "forms loaded");
  await setValue('select[aria-label="Lead Form"]', "31");
}

test("16+19 valid range → review (limits shown) → start", async () => {
  await openSyncForm();
  await setValue('input[aria-label="From date"]', "2026-09-01", "input");
  await setValue('input[aria-label="To date"]', "2026-09-30", "input");
  await hasText("30 days selected.");
  await click("Review sync");
  await hasText("Review before starting");
  await hasText("5,000 leads");
  await hasText("500 Meta requests");
  await hasText("never reported as completed until the whole range is covered");
  await click("Start sync");
  await hasText("Sync queued.");
  const post = calls(/\/meta\/sync-runs$/, "POST");
  assert(post.length === 1, "one start request");
  assert(JSON.stringify(post[0].body) === JSON.stringify({ form_id: 31, from: "2026-09-01", to: "2026-09-30" }), "exact body: " + JSON.stringify(post[0].body));
});

test("17 invalid range (start after end) blocked client-side", async () => {
  await openSyncForm();
  await setValue('input[aria-label="From date"]', "2026-09-20", "input");
  await setValue('input[aria-label="To date"]', "2026-09-10", "input");
  await click("Review sync");
  await hasText("The start date must be on or before the end date.");
  await lacksText("Review before starting");
  assert(calls(/sync-runs$/, "POST").length === 0, "nothing sent");
});

test("18 maximum range enforced (91 days rejected, future end rejected)", async () => {
  await openSyncForm();
  await setValue('input[aria-label="From date"]', "2026-06-01", "input");
  await setValue('input[aria-label="To date"]', "2026-08-30", "input");
  await click("Review sync");
  await hasText("at most 90 days");
  const tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate() + 1); const pad = (n) => String(n).padStart(2, "0");
  const t = `${tomorrow.getFullYear()}-${pad(tomorrow.getMonth() + 1)}-${pad(tomorrow.getDate())}`;
  await setValue('input[aria-label="From date"]', t, "input");
  await setValue('input[aria-label="To date"]', t, "input");
  await click("Review sync");
  await hasText("today at the latest");
  assert(calls(/sync-runs$/, "POST").length === 0, "nothing sent");
});

test("18b backend 422 range message is shown (backend authoritative)", async () => {
  await openSyncForm();
  S.over["POST /meta/sync-runs"] = err(422, "invalid_range", "The range may cover at most 60 days. Split a longer backfill into several syncs.");
  await setValue('input[aria-label="From date"]', "2026-07-01", "input");
  await setValue('input[aria-label="To date"]', "2026-09-15", "input");
  await click("Review sync");
  await click("Start sync");
  await hasText("at most 60 days");
});

test("20 progress display + bounded polling that stops", async () => {
  const st = baseState("client_admin");
  let n = 0;
  st.over["GET /meta/sync-runs"] = () => { n++; return paged([run(n >= 3 ? { status: "completed", completed_at: iso("2026-10-08T10:00:00Z"), checkpoint_at: iso("2026-10-01T00:00:00+05:30") } : {})]); };
  await login(null, "/meta/", st);
  await click("Import past leads");
  await hasText("Running");
  await hasText("Importing in the background");
  await hasText("Covered up to");
  for (const v of ["120", "90", "20", "7", "3"]) assert((await text()).includes(v), "count " + v);
  await waitFor(`document.body.innerText.includes("The whole date range was synced.")`, 40000, "completion via polling");
  const after = calls(/\/meta\/sync-runs\?/, "GET").length;
  await sleep(17000);
  assert(calls(/\/meta\/sync-runs\?/, "GET").length === after, "polling stopped after completion");
});

test("20b polling stops when the panel unmounts", async () => {
  const st = baseState("client_admin");
  st.runs = [run()]; // running forever
  await login(null, "/meta/", st);
  await click("Import past leads");
  await hasText("Running");
  await click("Overview");
  const before = calls(/\/meta\/sync-runs\?/, "GET").length;
  await sleep(17000);
  assert(calls(/\/meta\/sync-runs\?/, "GET").length === before, "no polling after unmount");
});

test("21 paused state says more work remains, never completed", async () => {
  const st = baseState("client_admin");
  st.runs = [run({ status: "paused", last_error: { category: "configuration", code: "lead_limit", at: null } })];
  await login(null, "/meta/", st);
  await click("Import past leads");
  await hasText("Paused — more to do");
  await hasText("More work remains and the sync can be resumed.");
  await lacksText("The whole date range was synced.");
  assert(!(await evaluate(`[...document.querySelectorAll("span")].some(s => s.innerText.trim() === "Completed")`)), "not labelled completed");
});

test("22 failed state (needs attention)", async () => {
  const st = baseState("client_admin");
  st.runs = [run({ status: "failed", last_error: { category: "authorization", code: "graph_200", at: null } })];
  await login(null, "/meta/", st);
  await click("Import past leads");
  await hasText("Failed");
  await hasText("needs attention");
  assert(await hasButton("Resume"), "resume offered");
});

test("23 resume", async () => {
  const st = baseState("client_admin");
  st.runs = [run({ status: "paused", last_error: { category: "configuration", code: "lead_limit", at: null } })];
  await login(null, "/meta/", st);
  await click("Import past leads");
  await click("Resume");
  await hasText("Sync resumed.");
  assert(calls(/\/meta\/sync-runs\/41\/resume$/, "POST").length === 1, "resume once");
});

test("24 concurrent sync 409", async () => {
  await openSyncForm();
  S.over["POST /meta/sync-runs"] = err(409, "sync_already_active", "A sync for this Lead Form is already in progress.");
  await setValue('input[aria-label="From date"]', "2026-09-01", "input");
  await setValue('input[aria-label="To date"]', "2026-09-02", "input");
  await click("Review sync");
  await click("Start sync");
  await hasText("A sync for this Lead Form is already in progress. Wait for it to finish or cancel it first.");
});

// Form source (Phase 9 correction): server-verified Forms only
function twoPageState() {
  const st = baseState("client_admin");
  st.pages = [page(), page({ id: 22, page_id: "222333", name: "Second Page" })];
  st.forms = {
    21: [form(), form({ id: 33, form_id: "9003", name: "Mismatched Form", meta_page_id: 99 })],
    22: [form({ id: 32, form_id: "9002", name: "Autumn Offer", meta_page_id: 22 })],
  };
  return st;
}
const formOptions = () => evaluate(`[...document.querySelectorAll('select[aria-label="Lead Form"] option')].filter(o => o.value).map(o => o.textContent)`);

test("F1 Forms are loaded from the selected connected Page only", async () => {
  await login(null, "/meta/", twoPageState());
  await click("Import past leads");
  await waitFor(`!!document.querySelector('select[aria-label="Facebook Page"] option[value="22"]')`, 15000, "page select");
  await setValue('select[aria-label="Facebook Page"]', "21");
  await waitFor(`[...document.querySelectorAll('select[aria-label="Lead Form"] option')].some(o => o.value === "31")`, 15000, "forms of page 21");
  assert(JSON.stringify(await formOptions()) === JSON.stringify(["Spring Offer"]), "page 21 shows only its own verified form: " + JSON.stringify(await formOptions()));
  assert(calls(/\/meta\/pages\/21\/forms$/, "GET").length >= 1, "forms fetched for page 21");
  await setValue('select[aria-label="Facebook Page"]', "22");
  await waitFor(`[...document.querySelectorAll('select[aria-label="Lead Form"] option')].some(o => o.value === "32")`, 15000, "forms of page 22");
  assert(JSON.stringify(await formOptions()) === JSON.stringify(["Autumn Offer"]), "page 22 shows only its own form");
  assert(calls(/\/meta\/pages\/22\/forms$/, "GET").length >= 1, "forms fetched for page 22");
});

test("F2+F5 selecting a discovered Form sends only that backend Form id", async () => {
  await login(null, "/meta/", twoPageState());
  await click("Import past leads");
  await waitFor(`!!document.querySelector('select[aria-label="Facebook Page"] option[value="22"]')`, 15000, "page select");
  await setValue('select[aria-label="Facebook Page"]', "22");
  await waitFor(`[...document.querySelectorAll('select[aria-label="Lead Form"] option')].some(o => o.value === "32")`, 15000, "forms");
  await setValue('select[aria-label="Lead Form"]', "32");
  await setValue('input[aria-label="From date"]', "2026-09-01", "input");
  await setValue('input[aria-label="To date"]', "2026-09-03", "input");
  await click("Review sync");
  await hasText("Autumn Offer");
  await click("Start sync");
  await hasText("Sync queued.");
  const post = calls(/\/meta\/sync-runs$/, "POST");
  assert(post.length === 1 && JSON.stringify(post[0].body) === JSON.stringify({ form_id: 32, from: "2026-09-01", to: "2026-09-03" }), "body: " + JSON.stringify(post[0]?.body));
});

test("F3 no arbitrary Form-ID registration UI exists", async () => {
  await login("client_admin", "/meta/");
  await click("Pages & forms");
  await click("Lead Forms");
  await hasText("Forms verified by the server for this Page.");
  await hasText("Spring Offer");
  const formArea = `[...document.querySelectorAll("h3")].find(h => h.textContent === "Lead Forms on this Page").parentElement`;
  assert((await evaluate(`${formArea}.querySelectorAll("input, textarea, form").length`)) === 0, "no input/form in Lead Forms area");
  const dom = await text();
  for (const phrase of ["Add form by ID", "Verify & add", "form ID in Meta Ads Manager"]) assert(!dom.includes(phrase), `found "${phrase}"`);
  assert(!(await evaluate(`[...document.querySelectorAll("input")].some(i => /form/i.test((i.getAttribute("aria-label") || "") + (i.placeholder || "") + (i.closest("label")?.textContent || "")))`)), "no form-id input anywhere");
  for (const t of ["Overview", "Import past leads", "Lead recovery"]) { await click(t); await sleep(500); }
  assert(calls(/\/forms$/, "POST").length === 0, "no Form registration request ever sent");
});

test("F7 Lead Forms list shows no Import on/off badge (flag not enforced)", async () => {
  const st = baseState("client_admin");
  st.forms = { 21: [form(), form({ id: 34, form_id: "9004", name: "Paused Offer", import_enabled: false })] };
  await login(null, "/meta/", st);
  await click("Pages & forms");
  await click("Lead Forms");
  await hasText("Spring Offer");
  await hasText("Paused Offer");
  const formArea = `[...document.querySelectorAll("h3")].find(h => h.textContent === "Lead Forms on this Page").parentElement`;
  const areaText = await evaluate(`${formArea}.textContent`);
  assert(!areaText.includes("Import on") && !areaText.includes("Import off"), "no Import on/off badge in Lead Forms: " + areaText);
  assert(areaText.includes("Last seen"), "other form details still shown");
});

test("F4+F6 a forged/foreign Form id is never sent; ownership never inferred from input", async () => {
  const st = twoPageState();
  st.forms[21].push(form({ id: 777, form_id: "OTHER", name: "Other tenant form", meta_page_id: 999 }));
  await login(null, "/meta/", st);
  await click("Import past leads");
  await waitFor(`!!document.querySelector('select[aria-label="Facebook Page"] option[value="21"]')`, 15000, "page select");
  await setValue('select[aria-label="Facebook Page"]', "21");
  await waitFor(`[...document.querySelectorAll('select[aria-label="Lead Form"] option')].some(o => o.value === "31")`, 15000, "forms");
  // Backend-returned rows whose Page doesn't match the selected Page are not offered.
  assert(!(await formOptions()).some((t) => t.includes("Other tenant") || t.includes("Mismatched")), "foreign/mismatched forms not listed");
  // DOM tampering: inject an option the backend never listed and select it.
  await evaluate(`(() => { const s = document.querySelector('select[aria-label="Lead Form"]'); const o = document.createElement("option"); o.value = "777"; o.textContent = "Injected"; s.appendChild(o); return true; })()`);
  await setValue('select[aria-label="Lead Form"]', "777");
  await setValue('input[aria-label="From date"]', "2026-09-01", "input");
  await setValue('input[aria-label="To date"]', "2026-09-02", "input");
  await click("Review sync");
  await sleep(600);
  await lacksText("Review before starting");
  assert(calls(/sync-runs$/, "POST").length === 0, "forged form id never sent");
  // The legitimate form still works, and the body carries no Page/tenant/ownership claims.
  await setValue('select[aria-label="Lead Form"]', "31");
  await click("Review sync");
  await click("Start sync");
  await hasText("Sync queued.");
  const all = REQUESTS.map((r) => r.url + JSON.stringify(r.body ?? ""));
  assert(!all.some((x) => x.includes("777")), "777 never appears in any request");
  const post = calls(/\/meta\/sync-runs$/, "POST");
  assert(post.length === 1 && Object.keys(post[0].body).join(",") === "form_id,from,to" && post[0].body.form_id === 31, "only backend form id, no page/tenant fields: " + JSON.stringify(post[0]?.body));
});

// Phase 10 frontend red team
test("X1 hostile Meta names and server messages render as inert text", async () => {
  const st = baseState("client_admin");
  st.connections = [conn({ meta_user_name: `<svg onload="window.__xss=3">` })];
  st.pages = [page({ name: `<img src=x onerror="window.__xss=1">` })];
  st.forms = { 21: [form({ name: `<script>window.__xss=2</script>` })] };
  st.over["POST /meta/submissions/51/replay"] = err(409, "some_future_code", `<img src=y onerror="window.__xss=4">`);
  await login(null, "/meta/", st);
  await hasText(`<svg onload="window.__xss=3">`);
  await click("Pages & forms");
  await hasText(`<img src=x onerror="window.__xss=1">`);
  await click("Lead Forms");
  await hasText(`<script>window.__xss=2</script>`);
  await click("Lead recovery");
  await click("Replay");
  await click("Replay lead");
  await hasText(`<img src=y onerror="window.__xss=4">`);
  await sleep(500);
  assert((await evaluate("typeof window.__xss")) === "undefined", "no injected script ran");
  assert((await evaluate(`document.querySelectorAll('img[src="x"], img[src="y"], main svg[onload], main script').length`)) === 0, "no injected elements");
});

test("X2 hostile OAuth URLs are never followed", async () => {
  const st = baseState("client_admin");
  st.connections = [];
  await login(null, "/meta/", st);
  await hasText("Meta isn't connected.");
  for (const bad of [
    "javascript:window.__xss=5",
    "data:text/html,<script>window.__xss=6</script>",
    "https://facebook.com.evil.example/dialog",
    "https://evilfacebook.com/dialog",
    "http://www.facebook.com/v26.0/dialog/oauth",
    "//evil.example/dialog",
    "https://www.facebook.com@evil.example/dialog",
  ]) {
    S.authUrl = bad;
    REQUESTS = [];
    await click("Connect Meta");
    await hasText("Couldn't start the Meta connection");
    await sleep(400);
    assert((await evaluate("location.pathname")).startsWith("/meta"), `stayed on /meta for ${bad}`);
    assert(!(await text()).includes("STUB-META-DIALOG"), `not navigated for ${bad}`);
    assert(REQUESTS.filter((r) => r.nav).length === 0, `no navigation request for ${bad}`);
  }
  assert((await evaluate("typeof window.__xss")) === "undefined", "no script ran");
});

test("X3 hand-built resource URLs expose nothing", async () => {
  await login("client_admin", "/meta/123/");
  await sleep(1500);
  assert(calls(/\/api\/(admin\/)?meta\//).length === 0, "no Meta API call for an unknown route");
  assert(!(await text()).includes("Kitchen Page"), "no Meta data rendered");
});

// Recovery
test("25-26 recoverable shows Replay; terminal has none", async () => {
  const st = baseState("client_admin");
  st.subs.quarantined = [sub(), sub({ id: 53, leadgen_id: "LG-T", quarantine_reason: "missing_identifiers" })];
  await login(null, "/meta/", st);
  await click("Lead recovery");
  await hasText("LG-777");
  await hasText("LG-T");
  const buttons = await evaluate(`[...document.querySelectorAll("li")].filter(li => li.querySelector("button")?.innerText.trim() === "Replay").map(li => li.innerText.includes("LG-777") ? "777" : li.innerText.includes("LG-T") ? "T" : "?")`);
  assert(JSON.stringify(buttons) === JSON.stringify(["777"]), "only the recoverable item has Replay: " + JSON.stringify(buttons));
  await hasText("Can't be processed. No action is possible.");
});

test("27 replay success does not claim import", async () => {
  await login("client_admin", "/meta/");
  await click("Lead recovery");
  await click("Replay");
  await hasText("A lead is never imported twice.");
  await click("Replay lead");
  await hasText("Replay queued.");
  await hasText("waiting for the result");
  await lacksText("Imported successfully");
  assert(calls(/\/meta\/submissions\/51\/replay$/, "POST").length === 1, "one replay");
});

for (const [code, expect] of [
  ["already_processed", "This lead was already imported. Nothing was changed."],
  ["in_progress", "This item is already being processed."],
  ["ownership_changed", "now connected to a different account"],
]) {
  test(`28-30 replay 409 ${code}`, async () => {
    const st = baseState("client_admin");
    st.over["POST /meta/submissions/51/replay"] = err(409, code, `server text ${CANARY.otherTenant}`);
    await login(null, "/meta/", st);
    await click("Lead recovery");
    await click("Replay");
    await click("Replay lead");
    await hasText(expect);
    await assertNoCanaries(code);
  });
}

// Super Admin
test("31 platform health", async () => {
  await login("super_admin", "/admin/meta/");
  await hasText("Platform health (all accounts)");
  await hasText("Webhook backlog: 4 events are waiting");
  await hasText("Dead letters");
  await click("Run health check now");
  await hasText("Checked 3 Pages");
  assert(calls(/\/admin\/meta\/health\/reconcile$/, "POST").length === 1, "reconcile once");
  await assertNoCanaries("platform health");
});

test("31b Client Admin is sent away from the platform console", async () => {
  await login("client_admin", "/admin/meta/");
  await waitFor(`location.pathname.startsWith("/meta")`, 20000, "redirect to /meta");
  assert(calls(/\/api\/admin\/meta\//).length === 0, "no platform calls by client admin");
});

test("32 tenant filter sends client_id and refreshes", async () => {
  await login("super_admin", "/admin/meta/");
  await click("Pages & connections");
  await hasText("Kitchen Page");
  REQUESTS = [];
  await setValue('select[aria-label="Filter by account"]', "6");
  await waitFor(`true`);
  await sleep(1500);
  assert(calls(/\/admin\/meta\/pages\?.*client_id=6/).length >= 1, "pages refetched with client_id=6");
  assert(calls(/\/admin\/meta\/connections\?.*client_id=6/).length >= 1, "connections refetched with client_id=6");
  await click("Lead recovery");
  await sleep(800);
  assert(calls(/\/admin\/meta\/submissions\?.*client_id=6/).length >= 1, "submissions filtered");
});

test("33-35 event replay: recoverable yes, terminal and resolved no", async () => {
  const st = baseState("super_admin");
  st.events = [
    evt(),
    evt({ id: 62, status: "quarantined", quarantine_reason: "malformed_payload", recovery_policy: "terminal", unresolved_leads: 0 }),
    evt({ id: 63, status: "processed", unresolved_leads: 0, last_error: null }),
    evt({ id: 64, status: "processed", unresolved_leads: 2, last_error: null }),
  ];
  await login(null, "/admin/meta/", st);
  await click("Webhook events");
  await hasText("Event #61");
  const replayable = await evaluate(`[...document.querySelectorAll("li")].filter(li => [...li.querySelectorAll("button")].some(b => b.innerText.trim() === "Replay")).map(li => (li.innerText.match(/Event #(\\d+)/) || [])[1])`);
  assert(JSON.stringify(replayable) === JSON.stringify(["61", "64"]), "replay only on 61 and 64: " + JSON.stringify(replayable));
  await hasText("Can never be processed");
  await hasText("Fully processed. Nothing to replay.");
  assert(calls(/\/admin\/meta\/events\?.*replayable=1/).length >= 1, "replayable filter used by default");
  await click("Replay");
  await hasText("re-derived from its Facebook Page");
  await click("Replay event");
  await hasText("Event #61 queued for replay");
  assert(calls(/\/admin\/meta\/events\/61\/replay$/, "POST").length === 1, "replay posted");
  await assertNoCanaries("events");
});

// Security
test("36-39 tokens, payload, field_data, raw Graph/SQL errors never rendered", async () => {
  const st = baseState("client_admin");
  st.over["GET /meta/sync-runs"] = { status: 500, body: { message: `${CANARY.sql} ${CANARY.graph}`, exception: "Illuminate\\Database\\QueryException", trace: [CANARY.sql] } };
  st.over["POST /meta/pages/21/verify-subscription"] = { status: 502, body: { message: CANARY.graph, error: { message: CANARY.graph, code: 100 } } };
  await login(null, "/meta/", st);
  await hasText("Asha Marketing");
  await click("Pages & forms");
  await hasText("Kitchen Page");
  await click("Check subscription");
  await hasText("The service is temporarily unavailable");
  await click("Import past leads");
  await hasText("The service is temporarily unavailable");
  await click("Lead recovery");
  await hasText("LG-777");
  await assertNoCanaries("security sweep");
});

test("40 nothing sensitive persisted client-side", async () => {
  await login("super_admin", "/admin/meta/");
  for (const t of ["Pages & connections", "Syncs", "Lead recovery", "Webhook events"]) { await click(t); await sleep(700); }
  const keys = await evaluate(`Object.keys(localStorage).concat(Object.keys(sessionStorage))`);
  assert(keys.every((k) => ["crm_token", "theme", "crm-theme"].includes(k) || !/meta|page|lead|event|sub/i.test(k)), "unexpected storage keys: " + keys.join(","));
  await assertNoCanaries("after browsing");
});

// OAuth
test("OAuth completion: fragment consumed, stripped, exchanged via API", async () => {
  const attempt = "3f1d2c4b-5a6e-4f70-8a9b-0c1d2e3f4a5b";
  const completion = "A".repeat(64);
  await login("client_admin", `/meta/#meta_oauth=authorized&attempt=${attempt}&completion=${completion}`);
  await hasText("Meta connected.");
  const post = calls(/\/meta\/oauth\/complete$/, "POST");
  assert(post.length === 1 && post[0].body.attempt === attempt && post[0].body.completion === completion, "complete posted once with fragment values");
  assert((await evaluate("location.hash")) === "", "fragment removed from URL");
  assert(!(await evaluate("location.href")).includes(completion), "completion not left in URL");
  const ls = await evaluate("JSON.stringify(localStorage) + JSON.stringify(sessionStorage)");
  assert(!ls.includes(completion), "completion not stored");
});

test("OAuth error fragment shows a safe message", async () => {
  await login("client_admin", "/meta/#meta_oauth=error&reason=authorization_denied");
  await hasText("Meta authorization was cancelled or denied.");
  assert((await evaluate("location.hash")) === "", "fragment removed");
  assert(calls(/oauth\/complete/).length === 0, "no completion attempted");
});

test("OAuth start follows only a Meta dialog URL", async () => {
  const st = baseState("client_admin");
  st.connections = [];
  st.authUrl = "https://evil.example/phish";
  await login(null, "/meta/", st);
  await click("Connect Meta");
  await hasText("Couldn't start the Meta connection");
  assert(calls(/evil\.example/).length === 0, "never navigated to a non-Meta URL");
  S.authUrl = "https://www.facebook.com/v26.0/dialog/oauth?client_id=1&state=s";
  await click("Connect Meta");
  await waitFor(`document.body.innerText.includes("STUB-META-DIALOG")`, 15000, "navigated to (stubbed) Meta dialog");
});

// Accessibility & responsive
test("a11y: tabs, names, keyboard", async () => {
  await login("client_admin", "/meta/");
  await hasText("Meta connection");
  const unnamed = await evaluate(`[...document.querySelectorAll("button, a, select, input")].filter(el => !(el.innerText||"").trim() && !el.getAttribute("aria-label") && !el.closest("label") && !el.title).map(el => el.outerHTML.slice(0, 80))`);
  assert(unnamed.length === 0, "unnamed controls: " + JSON.stringify(unnamed));
  assert(await evaluate(`document.querySelectorAll('[role="tablist"] [role="tab"][aria-selected="true"]').length === 1`), "one selected tab");
  await evaluate(`document.querySelector('[role="tab"][aria-selected="true"]').focus(); document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })); true`);
  await hasText("Facebook Pages");
  assert(await evaluate(`document.activeElement.getAttribute("role") === "tab" && document.activeElement.innerText.includes("Pages")`), "focus moved with arrow key");
  // Status not colour-only: every pill has text.
  assert(await evaluate(`[...document.querySelectorAll("span.rounded-full")].every(s => s.innerText.trim().length > 0)`), "pills carry text");
});

for (const [w, h] of [[768, 1024], [390, 844]]) {
  test(`responsive ${w}px: no horizontal overflow`, async () => {
    await send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: w < 500 });
    try {
      for (const [role, path, tab] of [["client_admin", "/meta/", "Import past leads"], ["client_admin", "/meta/", "Lead recovery"], ["super_admin", "/admin/meta/", "Webhook events"]]) {
        await login(role, path);
        await hasText("Meta Lead Ads");
        await click(tab);
        await sleep(1200);
        const over = await evaluate(`document.documentElement.scrollWidth - window.innerWidth`);
        const culprits = over > 1 ? await evaluate(`[...document.querySelectorAll("body *")].filter(e => e.getBoundingClientRect().right > window.innerWidth + 1).slice(-4).map(e => e.tagName + "." + (e.className && e.className.baseVal === undefined ? String(e.className).slice(0, 90) : "") + " w=" + Math.round(e.getBoundingClientRect().width))`) : [];
        assert(over <= 1, `${path} ${tab}: page overflows by ${over}px: ${JSON.stringify(culprits)}`);
        const shot = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true });
        writeFileSync(join(process.env.SHOTS ?? tmpdir(), `meta-${w}-${role}-${tab.replace(/\W+/g, "_")}.png`), Buffer.from(shot.data, "base64"));
      }
    } finally {
      await send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
    }
  });
}

// ── Runner ─────────────────────────────────────────────────────────────────
const { proc, dir } = await startChrome();
await setupDomains();
let pass = 0, fail = 0;
const failures = [];
for (const t of tests) {
  if (ONLY && !t.name.startsWith(ONLY)) continue;
  consoleErrors.length = 0;
  const started = Date.now();
  try {
    await t.fn();
    const relevant = consoleErrors.filter((e) => e && !/Download the React DevTools|Failed to load resource|favicon|net::ERR/i.test(e));
    if (relevant.length) throw new Error("console errors: " + relevant.slice(0, 3).join(" | "));
    pass++;
    console.log(`PASS ${t.name} (${Date.now() - started} ms)`);
  } catch (e) {
    fail++;
    failures.push(t.name);
    console.log(`FAIL ${t.name}: ${e.message}`);
    try {
      const shot = await send("Page.captureScreenshot", { format: "png" });
      writeFileSync(join(process.env.SHOTS ?? tmpdir(), `FAIL-${t.name.replace(/\W+/g, "_")}.png`), Buffer.from(shot.data, "base64"));
    } catch {}
  }
}
console.log(`\n${pass} passed, ${fail} failed${failures.length ? ": " + failures.join("; ") : ""}`);
ws.close();
proc.kill();
try { rmSync(dir, { recursive: true, force: true }); } catch {}
process.exit(fail ? 1 : 0);
