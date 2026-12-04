/**
 * Create (or refresh) two demo accounts for testing on a running Stakethread site:
 *
 *   - a founder account with one sample startup (cap table, rounds, ESOP, people, board meeting, filings)
 *   - a CA/CS firm account with three sample client companies in /practice
 *
 * Usage (passwords come from the environment, never from the repo):
 *
 *   DATABASE_URL=... DEMO_FOUNDER_PASSWORD=... DEMO_FIRM_PASSWORD=... \
 *     DB_DRIVER=neon-http NODE_USE_ENV_PROXY=1 npx tsx scripts/demo-accounts.ts [https://stakethread.mldynamic.com]
 *
 * Optional: DEMO_FOUNDER_EMAIL, DEMO_FIRM_EMAIL (default demo addresses on example.com), DEMO_MONTHS (default 12).
 *
 * How it works:
 *   1. Signs up each account through the public API, the same path a real user takes, so each gets its own
 *      organisation and nothing is written into anyone else's. If the account already exists it signs in.
 *   2. In the database: marks the demo email as verified (example.com has no inbox) and gives the demo
 *      organisation complimentary access for DEMO_MONTHS, so the 3-day trial never locks it. Only the
 *      organisation this script just signed in to is touched.
 *   3. Asks the app for its built-in sample companies (/api/onboarding/sample), one per request.
 *
 * Remove the sample data later with DELETE /api/onboarding/sample while signed in as the demo user.
 */
import { and, eq, inArray } from "drizzle-orm";
import { getDb, schema } from "../src/db";
import { ensureBillingSchema, setComp } from "../src/lib/billing/store";

const BASE = (process.argv[2] ?? process.env.APP_BASE_URL ?? "https://stakethread.mldynamic.com").replace(/\/$/, "");

interface DemoSpec {
  label: string;
  email: string;
  name: string;
  password: string;
  accountType: "company" | "practice";
  organisationName: string;
  comp: { plan: "growth" | "practice_pro"; companies: number };
}

function need(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Set ${name} (the demo password is never stored in the repo).`);
  return v;
}

class Client {
  private cookies = new Map<string, string>();
  async call(method: string, path: string, body?: unknown): Promise<{ status: number; json: Record<string, unknown> }> {
    const res = await fetch(`${BASE}${path}`, {
      method,
      redirect: "manual",
      headers: {
        origin: BASE,
        "content-type": "application/json",
        cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; "),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    for (const c of res.headers.getSetCookie?.() ?? []) {
      const [pair] = c.split(";");
      const i = pair!.indexOf("=");
      this.cookies.set(pair!.slice(0, i), pair!.slice(i + 1));
    }
    const text = await res.text();
    let json: Record<string, unknown> = {};
    try {
      json = text ? JSON.parse(text) : {};
    } catch {
      json = { raw: text.slice(0, 200) };
    }
    return { status: res.status, json };
  }
}

async function ensureAccount(spec: DemoSpec): Promise<Client> {
  const c = new Client();
  const reg = await c.call("POST", "/api/auth/register", {
    email: spec.email,
    name: spec.name,
    password: spec.password,
    accountType: spec.accountType,
    organisationName: spec.organisationName,
    country: "IN",
    acceptTerms: true,
  });
  if (reg.status === 201) {
    console.log(`${spec.label}: created ${spec.email}`);
    return c;
  }
  if (reg.status !== 409) throw new Error(`${spec.label}: sign-up failed (${reg.status}) ${JSON.stringify(reg.json)}`);
  const login = await c.call("POST", "/api/auth/login", { email: spec.email, password: spec.password });
  if (login.status !== 200) throw new Error(`${spec.label}: exists but sign-in failed (${login.status}) ${JSON.stringify(login.json)}`);
  console.log(`${spec.label}: signed in to existing ${spec.email}`);
  return c;
}

async function main() {
  const months = Number(process.env.DEMO_MONTHS ?? 12);
  const specs: DemoSpec[] = [
    {
      label: "founder",
      email: (process.env.DEMO_FOUNDER_EMAIL ?? "stakethread-demo-founder@example.com").toLowerCase(),
      name: "Demo Founder",
      password: need("DEMO_FOUNDER_PASSWORD"),
      accountType: "company",
      organisationName: "Demo Startup (test account)",
      comp: { plan: "growth", companies: 1 },
    },
    {
      label: "firm",
      email: (process.env.DEMO_FIRM_EMAIL ?? "stakethread-demo-firm@example.com").toLowerCase(),
      name: "Demo CA Partner",
      password: need("DEMO_FIRM_PASSWORD"),
      accountType: "practice",
      organisationName: "Demo CA & CS Associates (test account)",
      comp: { plan: "practice_pro", companies: 10 },
    },
  ];

  const db = await getDb({ autoSeed: false });
  await ensureBillingSchema(db);

  for (const spec of specs) {
    const client = await ensureAccount(spec);

    const [user] = await db.select().from(schema.workspaceUsers).where(eq(schema.workspaceUsers.email, spec.email)).limit(1);
    if (!user) throw new Error(`${spec.label}: user row not found after sign-up`);
    if (!user.emailVerifiedAt) {
      await db.update(schema.workspaceUsers).set({ emailVerifiedAt: new Date() }).where(eq(schema.workspaceUsers.id, user.id));
    }

    // The demo user's own organisations, where they are the owner. Never anyone else's.
    const owned = await db
      .select({ firmId: schema.orgMemberships.firmId })
      .from(schema.orgMemberships)
      .where(and(eq(schema.orgMemberships.userId, user.id), eq(schema.orgMemberships.role, "owner")));
    if (owned.length !== 1) throw new Error(`${spec.label}: expected exactly one owned organisation, found ${owned.length}`);
    const firmId = owned[0]!.firmId;
    const members = await db
      .select({ userId: schema.orgMemberships.userId })
      .from(schema.orgMemberships)
      .where(inArray(schema.orgMemberships.firmId, [firmId]));
    if (members.length !== 1) throw new Error(`${spec.label}: organisation ${firmId} has other members; refusing to touch it`);

    const until = new Date();
    until.setMonth(until.getMonth() + months);
    await setComp(db, firmId, { plan: spec.comp.plan, companies: spec.comp.companies, until, reason: "demo test account" });

    for (let i = 0; i < 5; i++) {
      const r = await client.call("POST", "/api/onboarding/sample");
      if (r.status !== 200 && r.status !== 201) throw new Error(`${spec.label}: sample failed (${r.status}) ${JSON.stringify(r.json)}`);
      if (r.json.created) console.log(`${spec.label}: added ${(r.json.created as { name: string }).name}`);
      if (!r.json.remaining) break;
    }
    const list = await client.call("GET", "/api/onboarding/sample");
    const names = ((list.json.samples as { name: string }[]) ?? []).map((s) => s.name);
    console.log(`${spec.label}: org ${firmId}, comp ${spec.comp.plan} until ${until.toDateString()}, companies: ${names.join(", ")}`);
  }
}

main().then(
  () => process.exit(0),
  (err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  },
);
