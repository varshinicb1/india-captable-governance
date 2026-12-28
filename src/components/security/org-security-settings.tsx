"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { Bot, KeyRound, Plus, Send, ShieldCheck, Trash2, Webhook } from "lucide-react";
import { toast } from "sonner";
import { Badge, Button, Field, Input, Modal, Select, Textarea } from "@/components/ui/primitives";
import { call, fmtDate, Panel, SecretBox } from "./shared";

const noopSubscribe = () => () => {};

export interface SecurityOrg {
  id: string;
  name: string;
  role: string;
}

interface Policy {
  requireMfa: boolean;
  ipAllowlist: string[];
  updatedBy: string;
  updatedAt: string | null;
}
interface ApiKey {
  id: string;
  name: string;
  prefix: string;
  scopes: string[];
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
}
interface Hook {
  id: string;
  url: string;
  createdAt: string;
  disabledAt: string | null;
  failures: number;
  lastStatus: number | null;
  lastDeliveryAt: string | null;
}

const SCOPES: Array<[string, string]> = [
  ["companies:read", "Company list and profile"],
  ["captable:read", "Cap table and share ledger"],
  ["compliance:read", "Compliance deadlines"],
];

/** /settings/security: organisation sign-in rules, API keys and webhooks. Owners and admins only. */
export function OrgSecuritySettings({ orgs, mfaEnabled }: { orgs: SecurityOrg[]; mfaEnabled: boolean }) {
  const [orgId, setOrgId] = useState(orgs[0]?.id ?? "");
  const q = `?org=${encodeURIComponent(orgId)}`;

  if (orgs.length === 0) {
    return (
      <Panel title="Organisation security" description="Only owners and admins can change these settings.">
        <p className="text-[13px] text-fg-muted">You aren&apos;t an owner or admin of any organisation.</p>
      </Panel>
    );
  }

  return (
    <div className="space-y-6">
      {orgs.length > 1 && (
        <div className="max-w-sm">
          <Field label="Organisation">
            <Select value={orgId} onChange={(e) => setOrgId(e.target.value)}>
              {orgs.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      )}
      <PolicyPanel key={`p-${orgId}`} q={q} mfaEnabled={mfaEnabled} />
      <AiAssistantsPanel key={`a-${orgId}`} q={q} mfaEnabled={mfaEnabled} />
      <ApiKeysPanel key={`k-${orgId}`} q={q} />
      <WebhooksPanel key={`w-${orgId}`} q={q} />
    </div>
  );
}

function PolicyPanel({ q, mfaEnabled }: { q: string; mfaEnabled: boolean }) {
  const [policy, setPolicy] = useState<Policy | null>(null);
  const [yourIp, setYourIp] = useState<string | null>(null);
  const [requireMfa, setRequireMfa] = useState(false);
  const [ips, setIps] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    void call<{ policy: Policy; yourIp: string | null }>(`/api/security/policy${q}`).then((r) => {
      if (!r.ok) return toast.error(r.json.error ?? "Couldn't load the security rules.");
      setPolicy(r.json.policy);
      setYourIp(r.json.yourIp);
      setRequireMfa(r.json.policy.requireMfa);
      setIps(r.json.policy.ipAllowlist.join("\n"));
    });
  }, [q]);

  const save = async () => {
    setSaving(true);
    const r = await call<{ policy: Policy }>(`/api/security/policy${q}`, "PUT", { requireMfa, ipAllowlist: ips.split(/[\s,]+/).filter(Boolean) });
    setSaving(false);
    if (!r.ok) return toast.error(r.json.error ?? "Couldn't save.");
    setPolicy(r.json.policy);
    setIps(r.json.policy.ipAllowlist.join("\n"));
    toast.success("Security rules saved.");
  };

  return (
    <Panel title="Sign-in rules" description="Apply to everyone who opens this organisation's companies, including CA/CS staff and API keys.">
      {!policy ? (
        <p className="text-[13px] text-fg-muted">Loading…</p>
      ) : (
        <div className="space-y-5">
          <label className="flex items-start gap-3 cursor-pointer">
            <input type="checkbox" className="mt-1 h-4 w-4 accent-[var(--color-accent,currentColor)]" checked={requireMfa} onChange={(e) => setRequireMfa(e.target.checked)} />
            <span className="min-w-0">
              <span className="block text-[13px] font-medium text-fg">Require two-step verification</span>
              <span className="block text-xs text-fg-muted">
                Members without it can still sign in, but must turn it on before they can open any company. A change takes up to 30 seconds to apply everywhere.
                {!mfaEnabled && " Turn it on for your own account first (Account & security)."}
              </span>
            </span>
          </label>
          <Field
            label="Allowed networks (optional)"
            hint={`One address or range per line, like 203.0.113.7 or 203.0.113.0/24. Leave empty to allow any network.${yourIp ? ` You're on ${yourIp}.` : ""}`}
          >
            <Textarea rows={4} value={ips} onChange={(e) => setIps(e.target.value)} placeholder={yourIp ?? "203.0.113.0/24"} className="font-mono text-[13px]" />
          </Field>
          {yourIp && !ips.includes(yourIp) && ips.trim() && (
            <button type="button" className="text-xs text-accent hover:underline" onClick={() => setIps((v) => `${v.trim()}\n${yourIp}`)}>
              Add my current address
            </button>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <Button onClick={save} disabled={saving}>
              <ShieldCheck className="h-3.5 w-3.5" /> Save rules
            </Button>
            {policy.updatedAt && (
              <span className="text-xs text-fg-muted">
                Last changed {fmtDate(policy.updatedAt)} by {policy.updatedBy}
              </span>
            )}
          </div>
        </div>
      )}
    </Panel>
  );
}

interface Connection {
  id: string;
  clientName: string;
  person: string;
  scopes: string[];
  createdAt: string;
  lastUsedAt: string | null;
  expiresAt: string;
}

/** Claude, ChatGPT and other assistants connected through the MCP connector. */
function AiAssistantsPanel({ q, mfaEnabled }: { q: string; mfaEnabled: boolean }) {
  const [rows, setRows] = useState<Connection[] | null>(null);
  const load = useCallback(async () => {
    const r = await call<{ connections: Connection[] }>(`/api/security/ai-connections${q}`);
    if (r.ok) setRows(r.json.connections);
  }, [q]);
  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);
  const base = useSyncExternalStore(
    noopSubscribe,
    () => window.location.origin,
    () => "",
  );
  const disconnect = async (c: Connection) => {
    if (!window.confirm(`Disconnect ${c.clientName} (${c.person})? It stops working at once.`)) return;
    const r = await call(`/api/security/ai-connections/${c.id}${q}`, "DELETE");
    if (!r.ok) return toast.error(r.json.error ?? "Couldn't disconnect.");
    toast.success("Disconnected.");
    void load();
  };

  return (
    <Panel
      id="ai"
      title="AI assistants"
      description="Ask Claude, ChatGPT or another assistant about your cap tables and deadlines. It reads only this organisation, and can at most save drafts for a person to review."
    >
      <div className="space-y-4">
        <SecretBox value={`${base}/mcp`} note="Paste this as a custom connector URL. The assistant asks you to sign in and approve, and you choose whether it may save drafts." />
        {!mfaEnabled && <p className="text-[13px] text-due">Turn on two-step verification in Account &amp; security before you connect an assistant.</p>}
        {rows && rows.length > 0 ? (
          <ul className="divide-y divide-line">
            {rows.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 text-[13px] text-fg">
                    <Bot className="h-3.5 w-3.5 text-fg-muted" aria-hidden /> {c.clientName} · {c.person}
                  </p>
                  <p className="text-xs text-fg-muted">
                    {c.scopes.includes("drafts:write") ? "Read and draft" : "Read only"} · connected {fmtDate(c.createdAt)} · last used {fmtDate(c.lastUsedAt)} · ends{" "}
                    {fmtDate(c.expiresAt)}
                  </p>
                </div>
                <Button size="sm" variant="ghost" onClick={() => disconnect(c)}>
                  Disconnect
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          rows && <p className="text-[13px] text-fg-muted">No assistants connected.</p>
        )}
        <details className="rounded-xl border border-line text-[13px]">
          <summary className="cursor-pointer px-4 py-2.5 font-medium text-fg-secondary">How to connect</summary>
          <div className="space-y-2 px-4 pb-4 text-fg-muted">
            <p>
              <span className="font-medium text-fg-secondary">Claude:</span> Settings, Connectors, Add custom connector. Name it Stakethread, paste the URL, then Connect.
            </p>
            <p>
              <span className="font-medium text-fg-secondary">ChatGPT:</span> add a custom MCP server (connector), paste the URL, choose OAuth, then Connect.
            </p>
            <p>
              <span className="font-medium text-fg-secondary">Claude Code or scripts:</span> use an API key from the next section.
            </p>
            <pre className="overflow-x-auto rounded-lg bg-surface-subtle p-3 font-mono text-[12px] text-fg">{`claude mcp add --transport http stakethread ${base}/mcp \\
  --header "Authorization: Bearer $STAKETHREAD_API_KEY"`}</pre>
            <p>Cap table reads show on each company&apos;s audit trail. Connections end after 90 days; removing a person from the organisation cuts theirs at once.</p>
          </div>
        </details>
      </div>
    </Panel>
  );
}

function ApiKeysPanel({ q }: { q: string }) {
  const [keys, setKeys] = useState<ApiKey[] | null>(null);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [scopes, setScopes] = useState<string[]>(["companies:read", "captable:read"]);
  const [newToken, setNewToken] = useState<string | null>(null);

  const load = useCallback(async () => {
    const r = await call<{ keys: ApiKey[] }>(`/api/security/api-keys${q}`);
    if (r.ok) setKeys(r.json.keys);
  }, [q]);
  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const create = async () => {
    const r = await call<{ token: string }>(`/api/security/api-keys${q}`, "POST", { name, scopes });
    if (!r.ok) return toast.error(r.json.error ?? "Couldn't create the key.");
    setNewToken(r.json.token);
    setName("");
    void load();
  };
  const revoke = async (k: ApiKey) => {
    if (!window.confirm(`Revoke "${k.name}"? Anything using it stops working at once.`)) return;
    const r = await call(`/api/security/api-keys/${k.id}${q}`, "DELETE");
    if (!r.ok) return toast.error(r.json.error ?? "Couldn't revoke.");
    toast.success("Key revoked.");
    void load();
  };
  // Same text on the server and the first client render (no hydration mismatch); the full origin after that.
  const base = useSyncExternalStore(
    noopSubscribe,
    () => window.location.origin,
    () => "",
  );

  return (
    <Panel title="API keys" description="Read-only access to this organisation's companies for your own tools, spreadsheets or BI.">
      <div className="space-y-4">
        {keys && keys.length > 0 && (
          <ul className="divide-y divide-line">
            {keys.map((k) => (
              <li key={k.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="text-[13px] text-fg flex flex-wrap items-center gap-2">
                    <KeyRound className="h-3.5 w-3.5 text-fg-muted" /> {k.name} <code className="font-mono text-xs text-fg-muted">{k.prefix}…</code>
                    {k.revokedAt && <Badge>Revoked</Badge>}
                  </p>
                  <p className="text-xs text-fg-muted">
                    {k.scopes.join(", ")} · created {fmtDate(k.createdAt)} · last used {fmtDate(k.lastUsedAt)}
                  </p>
                </div>
                {!k.revokedAt && (
                  <Button size="sm" variant="ghost" onClick={() => revoke(k)}>
                    Revoke
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
        <Button variant="secondary" onClick={() => { setNewToken(null); setOpen(true); }}>
          <Plus className="h-3.5 w-3.5" /> New API key
        </Button>
        <details className="rounded-xl border border-line text-[13px]">
          <summary className="cursor-pointer px-4 py-2.5 font-medium text-fg-secondary">How to call the API</summary>
          <div className="px-4 pb-4 space-y-2 text-fg-muted">
            <p>Keep the key in an environment variable (here STAKETHREAD_API_KEY) and send it in the Authorization header. Every call is read-only and limited to 1,000 an hour per key.</p>
            <pre className="overflow-x-auto rounded-lg bg-surface-subtle p-3 font-mono text-[12px] text-fg">{`curl -H "Authorization: Bearer $STAKETHREAD_API_KEY" \\
  ${base}/api/v1/companies`}</pre>
            <ul className="list-disc pl-5 space-y-0.5">
              <li><code className="font-mono">GET /api/v1/companies</code> and <code className="font-mono">/companies/{"{slug}"}</code></li>
              <li><code className="font-mono">GET /api/v1/companies/{"{slug}"}/cap-table</code></li>
              <li><code className="font-mono">GET /api/v1/companies/{"{slug}"}/ledger</code></li>
              <li><code className="font-mono">GET /api/v1/deadlines</code> (add <code className="font-mono">?include=filed</code> for filed ones)</li>
            </ul>
          </div>
        </details>
      </div>
      <Modal open={open} onOpenChange={setOpen} title={newToken ? "Copy your key now" : "New API key"} description={newToken ? undefined : "Give it a name you'll recognise and only the access it needs."}>
        {newToken ? (
          <div className="space-y-4">
            <SecretBox value={newToken} note="This is the only time the full key is shown. Store it in your tool's secret settings." />
            <Button onClick={() => setOpen(false)}>Done</Button>
          </div>
        ) : (
          <div className="space-y-4">
            <Field label="Name">
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Fund reporting sheet" maxLength={80} />
            </Field>
            <fieldset className="space-y-2">
              <legend className="text-[13px] font-medium text-fg-secondary mb-1">Access</legend>
              {SCOPES.map(([s, label]) => (
                <label key={s} className="flex items-center gap-2 text-[13px] text-fg cursor-pointer">
                  <input type="checkbox" className="h-4 w-4" checked={scopes.includes(s)} onChange={(e) => setScopes((v) => (e.target.checked ? [...v, s] : v.filter((x) => x !== s)))} />
                  {label}
                </label>
              ))}
            </fieldset>
            <Button onClick={create} disabled={name.trim().length < 2 || scopes.length === 0}>
              Create key
            </Button>
          </div>
        )}
      </Modal>
    </Panel>
  );
}

function WebhooksPanel({ q }: { q: string }) {
  const [hooks, setHooks] = useState<Hook[] | null>(null);
  const [url, setUrl] = useState("");
  const [secret, setSecret] = useState<string | null>(null);

  const load = useCallback(async () => {
    const r = await call<{ webhooks: Hook[] }>(`/api/security/webhooks${q}`);
    if (r.ok) setHooks(r.json.webhooks);
  }, [q]);
  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const add = async () => {
    const r = await call<{ secret: string }>(`/api/security/webhooks${q}`, "POST", { url });
    if (!r.ok) return toast.error(r.json.error ?? "Couldn't add the webhook.");
    setSecret(r.json.secret);
    setUrl("");
    void load();
  };
  const action = async (h: Hook, a: "test" | "enable") => {
    const r = await call<{ ok: boolean; status?: number }>(`/api/security/webhooks/${h.id}${q}`, "POST", { action: a });
    if (a === "test") (r.json.ok ? toast.success : toast.error)(r.json.ok ? `Delivered (HTTP ${r.json.status})` : `Not delivered (${r.json.status ? `HTTP ${r.json.status}` : "no response"})`);
    void load();
  };
  const remove = async (h: Hook) => {
    if (!window.confirm("Remove this webhook?")) return;
    await call(`/api/security/webhooks/${h.id}${q}`, "DELETE");
    void load();
  };

  return (
    <Panel
      title="Webhooks"
      description="We POST a small signed JSON message to your URL whenever something is recorded in a company's audit trail: allotments, transfers, filings, approvals and more."
    >
      <div className="space-y-4">
        {secret && <SecretBox value={secret} note="Signing secret, shown once. Check the Stakethread-Signature header: t=timestamp,v1=HMAC-SHA256 of “timestamp.body”." />}
        {hooks && hooks.length > 0 && (
          <ul className="divide-y divide-line">
            {hooks.map((h) => (
              <li key={h.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="text-[13px] text-fg break-all flex flex-wrap items-center gap-2">
                    <Webhook className="h-3.5 w-3.5 text-fg-muted shrink-0" /> {h.url}
                    {h.disabledAt && <Badge tone="rose">Paused after failures</Badge>}
                  </p>
                  <p className="text-xs text-fg-muted">
                    Last delivery {fmtDate(h.lastDeliveryAt)}
                    {h.lastStatus !== null && ` · HTTP ${h.lastStatus || "no response"}`}
                    {h.failures > 0 && ` · ${h.failures} failed in a row`}
                  </p>
                </div>
                <div className="flex gap-1">
                  {h.disabledAt ? (
                    <Button size="sm" variant="secondary" onClick={() => action(h, "enable")}>Resume</Button>
                  ) : (
                    <Button size="sm" variant="ghost" onClick={() => action(h, "test")}>
                      <Send className="h-3.5 w-3.5" /> Test
                    </Button>
                  )}
                  <Button size="sm" variant="ghost" onClick={() => remove(h)} aria-label="Remove webhook">
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-col sm:flex-row gap-2">
          <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://hooks.example.com/stakethread" className="flex-1" />
          <Button variant="secondary" onClick={add} disabled={!url.trim()}>
            <Plus className="h-3.5 w-3.5" /> Add webhook
          </Button>
        </div>
      </div>
    </Panel>
  );
}
