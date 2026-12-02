#!/usr/bin/env node
// Prepares a finished `next build` for `wrangler deploy`:
//
// 1. .cf-assets/  Static files Cloudflare serves straight from its edge
//    (Workers Static Assets). Requests for these never reach the Worker or wake
//    the container, and static asset requests are free on Cloudflare.
// 2. .cf-image/   The Docker build context for Dockerfile.cloudflare: just the
//    standalone server, so the container image comes from the same build as
//    the edge files and their hashed names always match.
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const out = path.join(root, ".cf-assets");
const nextStatic = path.join(root, ".next", "static");
const publicDir = path.join(root, "public");
const standalone = path.join(root, ".next", "standalone");
const imageCtx = path.join(root, ".cf-image");

if (!fs.existsSync(nextStatic)) {
  console.error("cf-prepare: .next/static not found. Run `npm run build` first.");
  process.exit(1);
}

if (!fs.existsSync(standalone)) {
  console.error("cf-prepare: .next/standalone not found. Is output: \"standalone\" set in next.config?");
  process.exit(1);
}

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

// public/ is served from the site root, the same as Next does.
if (fs.existsSync(publicDir)) fs.cpSync(publicDir, out, { recursive: true });
fs.cpSync(nextStatic, path.join(out, "_next", "static"), { recursive: true });

// Cache rules for the edge and the browser. _next/static file names are
// content-hashed, so they can be cached for a year. public/ files keep their
// names across deploys, so they get a shorter lifetime.
const headers = `/_next/static/*
  Cache-Control: public, max-age=31536000, immutable
  X-Content-Type-Options: nosniff
  Cross-Origin-Resource-Policy: same-origin

/mascot/*
  Cache-Control: public, max-age=86400, stale-while-revalidate=604800
  X-Content-Type-Options: nosniff

/brand/*
  Cache-Control: public, max-age=86400, stale-while-revalidate=604800
  X-Content-Type-Options: nosniff

/scenes/*
  Cache-Control: public, max-age=86400, stale-while-revalidate=604800
  X-Content-Type-Options: nosniff
`;
fs.writeFileSync(path.join(out, "_headers"), headers);

let count = 0;
let bytes = 0;
const walk = (dir) => {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(p);
    else {
      count += 1;
      bytes += fs.statSync(p).size;
    }
  }
};
walk(out);
console.log(`cf-prepare: ${count} edge files (${(bytes / 1024 / 1024).toFixed(1)} MB) ready in .cf-assets/`);

// Container build context.
fs.rmSync(imageCtx, { recursive: true, force: true });
fs.mkdirSync(imageCtx, { recursive: true });
fs.cpSync(standalone, path.join(imageCtx, "standalone"), {
  recursive: true,
  // Turbopack links hashed module aliases (e.g. .next/node_modules/pkg-<hash>)
  // with relative symlinks. Keep them relative so they still resolve in /app.
  verbatimSymlinks: true,
  // Never bake a local database or env files into the image.
  filter: (src) => !/[\\/](\.data|\.env[^\\/]*)$/.test(src),
});
fs.cpSync(nextStatic, path.join(imageCtx, "static"), { recursive: true });
if (fs.existsSync(publicDir)) fs.cpSync(publicDir, path.join(imageCtx, "public"), { recursive: true });
fs.cpSync(path.join(root, "drizzle"), path.join(imageCtx, "drizzle"), { recursive: true });
console.log("cf-prepare: container build context ready in .cf-image/");
