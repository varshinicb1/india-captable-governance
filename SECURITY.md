# Security

## Reporting a vulnerability

Email **legal@mldynamicsolutions.in** with steps to reproduce. Please do not open a public issue. We acknowledge reports within three working days and aim to fix high-severity issues within 14 days. See also `/.well-known/security.txt`.

## Required production settings

Set both before going live. Without `ENCRYPTION_MASTER_KEY`, file uploads are refused in production so no file is ever encrypted under the public development key.

| Variable | Purpose | How to generate |
| --- | --- | --- |
| `SESSION_SECRET` | Signs session cookies and download links | `openssl rand -hex 32` |
| `ENCRYPTION_MASTER_KEY` | Root key for field and file encryption | `openssl rand -hex 32` |

Store them as Cloudflare secrets (`wrangler secret put NAME`) or your platform's secret manager. Never commit them. Rotating `ENCRYPTION_MASTER_KEY` makes existing encrypted data unreadable, so back it up in a password manager.

## File storage

See [docs/SECURITY_AND_COMPLIANCE.md](docs/SECURITY_AND_COMPLIANCE.md#file-storage) for the storage, scanning and retention design and the optional R2 and ClamAV settings.
