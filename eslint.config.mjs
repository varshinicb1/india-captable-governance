import next from "eslint-config-next";

const config = [...next, { ignores: [".next/**", "drizzle/**", "node_modules/**", ".wrangler/**", ".open-next/**", "cloudflare/**", "desktop/**", "next-env.d.ts"] }];

export default config;
