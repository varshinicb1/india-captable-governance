import type { NextConfig } from "next";
import path from "node:path";

const securityHeaders = [
  {
    key: "Content-Security-Policy",
    value: [
      "default-src 'self'",
      // Cloudflare Web Analytics (cookieless, injected by Cloudflare) loads its beacon from static.cloudflareinsights.com.
      // Razorpay Checkout loads its script and opens its payment frame from these hosts.
      "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' https://checkout.razorpay.com https://static.cloudflareinsights.com",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob: https://lh3.googleusercontent.com https://*.razorpay.com",
      "font-src 'self' data:",
      "connect-src 'self' https://api.razorpay.com https://lumberjack.razorpay.com https://cloudflareinsights.com",
      "frame-src https://api.razorpay.com https://checkout.razorpay.com https://static.cloudflareinsights.com",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "object-src 'none'",
      "worker-src 'self'",
      "manifest-src 'self'",
      "upgrade-insecure-requests",
    ].join("; "),
  },
  {
    key: "Strict-Transport-Security",
    value: "max-age=63072000; includeSubDomains; preload",
  },
  {
    key: "X-Frame-Options",
    value: "DENY",
  },
  {
    key: "X-Content-Type-Options",
    value: "nosniff",
  },
  {
    key: "Cross-Origin-Opener-Policy",
    value: "same-origin",
  },
  {
    key: "Cross-Origin-Resource-Policy",
    value: "same-origin",
  },
  {
    key: "Referrer-Policy",
    value: "strict-origin-when-cross-origin",
  },
  {
    key: "Permissions-Policy",
    value: 'camera=(), microphone=(), geolocation=(), browsing-topics=(), payment=(self "https://api.razorpay.com" "https://checkout.razorpay.com")',
  },
];

// Set by `npm run cf:build`: the Worker talks to Neon over HTTP, so PGlite is left out.
const cloudflareBuild = process.env.CF_WORKERS_BUILD === "1";

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  serverExternalPackages: cloudflareBuild ? [] : ["@electric-sql/pglite", "pg"],
  outputFileTracingIncludes: {
    "/**": cloudflareBuild
      ? ["./drizzle/**/*", "./assets/og/**/*"]
      : ["./drizzle/**/*", "./assets/og/**/*", "./node_modules/@electric-sql/pglite/dist/**/*"],
  },
  ...(cloudflareBuild
    ? {
        turbopack: {
          resolveAlias: {
            "@electric-sql/pglite": "./src/db/pglite-stub.ts",
            // Document export libraries load only in the browser; keep them out of the Worker.
            ...Object.fromEntries(
              ["docx", "jspdf", "html-to-image"].map((m) => [m, { browser: m, default: "./src/lib/letterhead/export-server-stub.ts" }]),
            ),
            // The Worker only ever uses the Neon HTTP driver (src/db/index.ts); the rest run in Node.
            ...Object.fromEntries(
              [
                "pg",
                "drizzle-orm/node-postgres",
                "drizzle-orm/node-postgres/migrator",
                "drizzle-orm/neon-http/migrator",
                "drizzle-orm/pglite",
                "drizzle-orm/pglite/migrator",
              ].map((m) => [m, "./src/db/driver-server-stub.ts"]),
            ),
            // QR codes for 2FA setup are drawn in the browser.
            qrcode: { browser: "qrcode", default: "./src/lib/letterhead/export-server-stub.ts" },
            // Animation engines render only in the browser; keep them out of the Worker too.
            ...Object.fromEntries(
              ["@rive-app/react-canvas", "lottie-web/build/player/lottie_light"].map((m) => [m, { browser: m, default: "./src/lib/brand/animation-server-stub.ts" }]),
            ),
          },
        },
        webpack: (config: { resolve: { alias: Record<string, string> } }) => {
          config.resolve.alias["@electric-sql/pglite"] = path.resolve("./src/db/pglite-stub.ts");
          return config;
        },
      }
    : {}),
  outputFileTracingExcludes: {
    "/**": ["./.data/**/*"],
  },
  // Short addresses for the desktop app's one-line installers (served by src/app/api/desktop-install).
  async rewrites() {
    return {
      beforeFiles: [
        { source: "/install.sh", destination: "/api/desktop-install/unix" },
        { source: "/install/windows.ps1", destination: "/api/desktop-install/windows" },
      ],
      afterFiles: [],
      fallback: [],
    };
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: securityHeaders,
      },
      // Uploaded files are served as attachments; a sandboxing CSP stops one ever running as a page.
      ...["/api/files/:path*", "/api/share/:token/files/:fileId"].map((source) => ({
        source,
        headers: [{ key: "Content-Security-Policy", value: "default-src 'none'; sandbox" }],
      })),
      {
        // Razorpay opens bank and 3-D Secure pages in a popup that must be able to report back.
        source: "/billing",
        headers: [{ key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" }],
      },
    ];
  },
};

export default nextConfig;
