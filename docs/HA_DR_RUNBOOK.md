# High availability & disaster recovery

This file used to describe a Kubernetes setup (replicas, PgBouncer, WAL archiving) that is not
what runs in production. The live app runs on one Cloudflare Worker with a Neon database.

The real procedures (outages, bad deploys, rollback, restoring data, telling customers) are in
[RUNBOOK.md](./RUNBOOK.md). The Kubernetes manifests in `deploy/k8s/` are kept for anyone who
self-hosts, but nothing in production uses them.
