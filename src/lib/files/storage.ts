import fs from "node:fs/promises";
import path from "node:path";
import { AwsClient } from "aws4fetch";

/**
 * Object storage for uploaded files. Bytes reaching this layer are already encrypted
 * (see envelope.ts), so neither the local disk nor the bucket ever holds plaintext.
 *
 * Drivers:
 *  - "r2": Cloudflare R2 through its S3-compatible API (free tier: 10 GB stored,
 *    1M writes and 10M reads a month, no egress fees). Selected when R2_BUCKET,
 *    R2_ACCOUNT_ID, R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY are set.
 *  - "local": a directory on disk (FILE_STORAGE_DIR, default ./.data/files) for local
 *    development and single-node installs.
 */
export interface ObjectStore {
  readonly driver: "r2" | "local";
  put(key: string, body: Uint8Array): Promise<void>;
  get(key: string): Promise<Uint8Array | null>;
  delete(key: string): Promise<void>;
}

const SAFE_KEY = /^[a-z0-9][a-z0-9/_-]{0,200}$/;

function assertSafeKey(key: string) {
  if (!SAFE_KEY.test(key) || key.includes("..") || key.includes("//")) {
    throw new Error("Invalid storage key");
  }
}

class LocalStore implements ObjectStore {
  readonly driver = "local" as const;
  constructor(private readonly root: string) {}

  private resolve(key: string) {
    assertSafeKey(key);
    const full = path.resolve(this.root, key);
    if (!full.startsWith(path.resolve(this.root) + path.sep)) throw new Error("Invalid storage key");
    return full;
  }

  async put(key: string, body: Uint8Array) {
    const full = this.resolve(key);
    await fs.mkdir(path.dirname(full), { recursive: true, mode: 0o700 });
    const tmp = `${full}.${process.pid}.tmp`;
    await fs.writeFile(tmp, body, { mode: 0o600 });
    await fs.rename(tmp, full);
  }

  async get(key: string) {
    try {
      return new Uint8Array(await fs.readFile(this.resolve(key)));
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw err;
    }
  }

  async delete(key: string) {
    await fs.rm(this.resolve(key), { force: true });
  }
}

class R2Store implements ObjectStore {
  readonly driver = "r2" as const;
  private readonly client: AwsClient;
  private readonly base: string;

  constructor(cfg: { accountId: string; bucket: string; accessKeyId: string; secretAccessKey: string; endpoint?: string }) {
    this.client = new AwsClient({
      accessKeyId: cfg.accessKeyId,
      secretAccessKey: cfg.secretAccessKey,
      service: "s3",
      region: "auto",
    });
    const endpoint = (cfg.endpoint || `https://${cfg.accountId}.r2.cloudflarestorage.com`).replace(/\/+$/, "");
    this.base = `${endpoint}/${encodeURIComponent(cfg.bucket)}`;
  }

  private url(key: string) {
    assertSafeKey(key);
    return `${this.base}/${key.split("/").map(encodeURIComponent).join("/")}`;
  }

  async put(key: string, body: Uint8Array) {
    const res = await this.client.fetch(this.url(key), {
      method: "PUT",
      body: Buffer.from(body),
      headers: { "content-type": "application/octet-stream" },
    });
    if (!res.ok) throw new Error(`Object storage write failed (${res.status})`);
  }

  async get(key: string) {
    const res = await this.client.fetch(this.url(key), { method: "GET" });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`Object storage read failed (${res.status})`);
    return new Uint8Array(await res.arrayBuffer());
  }

  async delete(key: string) {
    const res = await this.client.fetch(this.url(key), { method: "DELETE" });
    if (!res.ok && res.status !== 404) throw new Error(`Object storage delete failed (${res.status})`);
  }
}

const g = globalThis as unknown as { __objectStore?: ObjectStore };

export function getObjectStore(): ObjectStore {
  if (g.__objectStore) return g.__objectStore;
  const { R2_ACCOUNT_ID, R2_BUCKET, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_ENDPOINT } = process.env;
  if (R2_BUCKET && R2_ACCESS_KEY_ID && R2_SECRET_ACCESS_KEY && (R2_ACCOUNT_ID || R2_ENDPOINT)) {
    g.__objectStore = new R2Store({
      accountId: R2_ACCOUNT_ID ?? "",
      bucket: R2_BUCKET,
      accessKeyId: R2_ACCESS_KEY_ID,
      secretAccessKey: R2_SECRET_ACCESS_KEY,
      endpoint: R2_ENDPOINT,
    });
  } else {
    g.__objectStore = new LocalStore(process.env.FILE_STORAGE_DIR ?? path.join(process.cwd(), ".data", "files"));
  }
  return g.__objectStore;
}

/** Test hook: swap in an in-memory or fake store. */
export function setObjectStoreForTests(store: ObjectStore | undefined) {
  g.__objectStore = store;
}

export class MemoryStore implements ObjectStore {
  readonly driver = "local" as const;
  readonly objects = new Map<string, Uint8Array>();
  async put(key: string, body: Uint8Array) {
    assertSafeKey(key);
    this.objects.set(key, body);
  }
  async get(key: string) {
    return this.objects.get(key) ?? null;
  }
  async delete(key: string) {
    this.objects.delete(key);
  }
}
