/**
 * IP allowlist matching for organisation security policies. Pure and dependency-free.
 * Accepts single addresses and CIDR ranges, IPv4 and IPv6 ("203.0.113.7", "203.0.113.0/24", "2001:db8::/32").
 */

type Parsed = { v: 4 | 6; n: bigint };

function parseV4(s: string): bigint | null {
  const parts = s.split(".");
  if (parts.length !== 4) return null;
  let n = BigInt(0);
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p)) return null;
    const x = Number(p);
    if (x > 255) return null;
    n = (n << BigInt(8)) | BigInt(x);
  }
  return n;
}

function parseV6(s: string): bigint | null {
  let str = s.toLowerCase();
  if (str.includes("%")) str = str.slice(0, str.indexOf("%"));
  // IPv4-mapped tail, e.g. ::ffff:203.0.113.7
  const v4Tail = /(\d+\.\d+\.\d+\.\d+)$/.exec(str);
  if (v4Tail) {
    const v4 = parseV4(v4Tail[1]!);
    if (v4 === null) return null;
    const hi = Number(v4 >> BigInt(16));
    const lo = Number(v4 & BigInt(0xffff));
    str = `${str.slice(0, -v4Tail[1]!.length)}${hi.toString(16)}:${lo.toString(16)}`;
  }
  const halves = str.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const missing = 8 - head.length - tail.length;
  if (halves.length === 1 ? head.length !== 8 : missing < 1) return null;
  const groups = [...head, ...Array(halves.length === 2 ? missing : 0).fill("0"), ...tail];
  let n = BigInt(0);
  for (const g of groups) {
    if (!/^[0-9a-f]{1,4}$/.test(g)) return null;
    n = (n << BigInt(16)) | BigInt(parseInt(g, 16));
  }
  return n;
}

export function parseIp(s: string): Parsed | null {
  const t = s.trim();
  if (!t) return null;
  const v4 = parseV4(t);
  if (v4 !== null) return { v: 4, n: v4 };
  if (!t.includes(":")) return null;
  const v6 = parseV6(t);
  if (v6 === null) return null;
  // Treat IPv4-mapped IPv6 (::ffff:a.b.c.d) as the IPv4 address.
  if (v6 >> BigInt(32) === BigInt(0xffff)) return { v: 4, n: v6 & BigInt(0xffffffff) };
  return { v: 6, n: v6 };
}

export interface CidrRule {
  v: 4 | 6;
  base: bigint;
  bits: number;
}

/** Parses one allowlist entry; returns null when it is not a valid address or range. */
export function parseCidr(entry: string): CidrRule | null {
  const [addr, bitsRaw, extra] = entry.trim().split("/");
  if (extra !== undefined || !addr) return null;
  const ip = parseIp(addr);
  if (!ip) return null;
  const max = ip.v === 4 ? 32 : 128;
  if (bitsRaw !== undefined && !/^\d{1,3}$/.test(bitsRaw)) return null;
  const bits = bitsRaw === undefined ? max : Number(bitsRaw);
  if (bits < 0 || bits > max) return null;
  // Very wide ranges defeat the point of an allowlist.
  if ((ip.v === 4 && bits < 8) || (ip.v === 6 && bits < 16)) return null;
  const shift = BigInt(max - bits);
  return { v: ip.v, base: (ip.n >> shift) << shift, bits };
}

export function ipMatches(ip: string, rules: CidrRule[]): boolean {
  const p = parseIp(ip);
  if (!p) return false;
  return rules.some((r) => {
    if (r.v !== p.v) return false;
    const shift = BigInt((r.v === 4 ? 32 : 128) - r.bits);
    return (p.n >> shift) << shift === r.base;
  });
}

/** Cleans a list typed by a person: trims, drops blanks and duplicates, and reports invalid entries. */
export function normaliseAllowlist(entries: string[]): { valid: string[]; invalid: string[] } {
  const valid: string[] = [];
  const invalid: string[] = [];
  for (const raw of entries) {
    const e = raw.trim();
    if (!e) continue;
    if (parseCidr(e)) {
      if (!valid.includes(e)) valid.push(e);
    } else invalid.push(e);
  }
  return { valid, invalid };
}

export function isIpAllowed(ip: string, allowlist: string[]): boolean {
  if (allowlist.length === 0) return true;
  const rules = allowlist.map(parseCidr).filter((r): r is CidrRule => r !== null);
  return ipMatches(ip, rules);
}
