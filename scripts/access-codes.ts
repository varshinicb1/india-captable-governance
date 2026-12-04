/**
 * Manage access codes (full access without the trial lock).
 *
 *   DATABASE_URL=... DB_DRIVER=neon-http NODE_USE_ENV_PROXY=1 npx tsx scripts/access-codes.ts create --label "Launch partners" [--max-uses 50] [--expires 2027-03-31] [--days 365]
 *   ... scripts/access-codes.ts list
 *   ... scripts/access-codes.ts revoke <id> [--remove-access]
 *
 * `create` prints the code ONCE. Only its hash is stored, so it can't be shown again: copy it somewhere safe.
 * Never commit a code to the repository.
 */
import { getDb } from "../src/db";
import { createAccessCode, listAccessCodes, revokeAccessCode } from "../src/lib/billing/access-codes";

function flag(args: string[], name: string): string | undefined {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
}

async function main() {
  const [cmd, ...args] = process.argv.slice(2);
  const db = await getDb();
  if (cmd === "create") {
    const maxUses = flag(args, "max-uses");
    const expires = flag(args, "expires");
    const days = flag(args, "days");
    const { code, row } = await createAccessCode(db, {
      label: flag(args, "label") ?? "",
      maxUses: maxUses ? Number(maxUses) : null,
      expiresAt: expires ? new Date(expires) : null,
      compDays: days ? Number(days) : null,
      createdBy: "scripts/access-codes.ts",
    });
    console.log(`Created ${row.id} (${row.label || "no label"}): plan ${row.plan}, ${row.companies} companies, max uses ${row.maxUses ?? "unlimited"}, expires ${row.expiresAt?.toISOString() ?? "never"}`);
    console.log(`CODE: ${code}`);
  } else if (cmd === "list") {
    for (const r of await listAccessCodes(db)) {
      const state = r.revokedAt ? "revoked" : r.expiresAt && r.expiresAt < new Date() ? "expired" : "active";
      console.log(`${r.id}  ${state.padEnd(7)}  uses ${r.uses}/${r.maxUses ?? "∞"}  expires ${r.expiresAt?.toISOString().slice(0, 10) ?? "never"}  ${r.label}`);
    }
  } else if (cmd === "revoke" && args[0]) {
    const ok = await revokeAccessCode(db, args[0], { removeAccess: args.includes("--remove-access") });
    console.log(ok ? `Revoked ${args[0]}` : `No active code ${args[0]}`);
  } else {
    console.log("Usage: access-codes.ts create [--label X] [--max-uses N] [--expires YYYY-MM-DD] [--days N] | list | revoke <id> [--remove-access]");
    process.exitCode = 1;
  }
}

main().then(
  () => process.exit(process.exitCode ?? 0),
  (err) => {
    console.error(err);
    process.exit(1);
  },
);
