import next from "eslint-config-next";

const config = [...next, { ignores: [".next/**", "drizzle/**", "node_modules/**", ".wrangler/**", ".cf-assets/**", ".cf-image/**", "cloudflare/**", "next-env.d.ts"] }];

export default config;
