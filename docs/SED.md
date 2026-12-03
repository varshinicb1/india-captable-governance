# Security Engineering Design (SED) — Stakethread

## 1. Threat Model & Trust Boundaries
Stakethread handles sensitive corporate governance data (equity registers, confidential CA/CS draft review remarks, and simulated diligence rooms). Its security architecture assumes untrusted client networks, potential credential-stuffing bots, cross-origin browser requests, and database-level read exposure.

## 2. Cryptographic Controls at Rest (`src/lib/security/crypto.ts`)
- **Algorithm**: Envelope **AES-256-GCM** with 96-bit cryptographically random IVs (`crypto.randomBytes(12)`) and 128-bit authentication tags.
- **Per-Startup Key Isolation**: Data Encryption Keys (DEKs) are derived deterministically per startup scope via **HKDF-SHA256** (`crypto.hkdfSync`) from `ENCRYPTION_MASTER_KEY` (or clearly labeled local demo fallback when unset).
- **AAD Binding**: Every ciphertext binds Additional Authenticated Data (`startupId|recordId`). Transplanting ciphertext across startups or records, or flipping any IV/tag/ciphertext bit, causes immediate GCM authentication failure.
- **Protected Fields**: Secretarial draft `reviewNotes`, confidential instrument `notes`, and enrolled user TOTP MFA secrets (`mfaSecretEnc`).

## 3. Tamper-Evident Corporate Audit Ledger (`src/lib/security/audit-chain.ts`)
- Every instrument mutation, secretarial draft generation/human-review sign-off, data-room link creation/revocation, DPDP erasure drill, and authentication event appends a monotonically sequenced row (`seq`, `prevHash`, `entryHash`).
- `entryHash = SHA256(prevHash + "|" + canonicalJSON(payload))`, anchored to `GENESIS_HASH = 0^64`.
- `POST /api/audit/verify` and `/audit` recompute every link from genesis and pinpoint exact sequence numbers and IDs if any row is altered, reordered, or deleted.

## 4. Identity, MFA & Session Hardening (`src/lib/security/auth.ts`, `totp.ts`, `lockout.ts`)
- **Password Hashing**: Salted `scrypt` (`N=16384, r=8, p=1`, 128-bit random salt, 64-byte key) compared via `crypto.timingSafeEqual`.
- **Anti-Enumeration**: Unknown emails run identical constant-work dummy `scrypt` verification and return generic error text.
- **Progressive Lockout**: 5 failed attempts trigger exponential lockout (`30s -> 60s -> 120s -> ... -> 15m`) with HTTP `429` + `Retry-After`.
- **MFA**: RFC 6238 TOTP (160-bit Base32 secret, `otpauth://` provisioning, 6-digit HMAC-SHA1 with ±1 step skew window and constant-time comparison).
- **Session Revocation**: Stateless HMAC-SHA256 signed `HttpOnly` `SameSite=Lax` cookies carry `sessionVersion`, verified against DB on each session read; `POST /api/auth/revoke-all` increments `sessionVersion` to immediately invalidate every active session globally.

## 5. Edge & Transport Hardening (`next.config.ts`, `src/proxy.ts`)
- Strict `Content-Security-Policy`, `Strict-Transport-Security`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Resource-Policy: same-origin`, `Referrer-Policy`, and `Permissions-Policy`.
- Correlation header `x-request-id` propagated across every request/response.
- **CSRF Origin Guard**: Rejects cross-origin mutating `/api/*` requests (`POST`/`PATCH`/`PUT`/`DELETE`) with HTTP `403`.
- **Sliding-Window Rate Limiter**: Enforces per-IP buckets on `/api/*` (stricter bucket for `/api/auth/*`) emitting `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `X-RateLimit-Reset`, and `Retry-After`.

## 6. Legal & Regulatory Boundary
All technical controls support governance readiness and privacy hygiene (India DPDP Act 2023, GDPR, SOC 2, ISO 27001). They do **not** constitute legal advice, CA/CS certification, or regulatory filing completion on MCA21 or RBI FIRMS.
