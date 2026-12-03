import { describe, expect, it } from "vitest";
import { generateKeyPairSync } from "node:crypto";
import { handleBackupRequest, importBackupPublicKey, sealTable } from "./backup";
import { openTable } from "../scripts/backup-restore";

const { publicKey, privateKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
  publicKeyEncoding: { type: "spki", format: "pem" },
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
});

describe("encrypted backups", () => {
  it("round-trips a table through seal (Worker) and open (restore script)", async () => {
    const json = JSON.stringify([{ id: "a", pan: "sealed:xyz", note: "नमस्ते" }, { id: "b", pan: null }]);
    const { blob, sha256 } = await sealTable("shareholders", json, await importBackupPublicKey(publicKey));
    expect(Buffer.from(blob).includes(Buffer.from("नमस्ते"))).toBe(false);
    const out = openTable(Buffer.from(blob), privateKey);
    expect(out).toEqual({ table: "shareholders", json });
    expect(sha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it("cannot be opened with a different private key", async () => {
    const other = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } });
    const { blob } = await sealTable("t", "[]", await importBackupPublicKey(publicKey));
    expect(() => openTable(Buffer.from(blob), other.privateKey)).toThrow();
  });

  it("detects tampering", async () => {
    const { blob } = await sealTable("t", "[1,2,3]", await importBackupPublicKey(publicKey));
    blob[blob.length - 20] ^= 1;
    expect(() => openTable(Buffer.from(blob), privateKey)).toThrow();
  });

  it("refuses the batch endpoint without the cron token and hides other internal paths", async () => {
    const env = { SESSION_SECRET: "x".repeat(32) };
    const post = new Request("https://s.test/__internal/backup", { method: "POST", body: "{}" });
    expect((await handleBackupRequest(post, env))?.status).toBe(404);
    expect((await handleBackupRequest(new Request("https://s.test/__internal/anything"), env))?.status).toBe(404);
    expect(await handleBackupRequest(new Request("https://s.test/dashboard"), env)).toBeNull();
  });

  it("reports backup age without revealing data", async () => {
    const createdAt = new Date(Date.now() - 2 * 3_600_000).toISOString();
    const FILES = { put: async () => undefined, get: async () => ({ text: async () => JSON.stringify({ date: "x", createdAt, tables: 5, totalRows: 9 }) }) };
    const res = await handleBackupRequest(new Request("https://s.test/__internal/backup-status"), { FILES });
    const body = (await res!.json()) as Record<string, unknown>;
    expect(body).toEqual({ lastBackupAt: createdAt, ageHours: 2, ok: true });
  });
});
