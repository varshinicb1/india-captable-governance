import next from "eslint-config-next";

const config = [...next, { ignores: [".next/**", "drizzle/**", "node_modules/**", ".wrangler/**", "cloudflare/**", "next-env.d.ts"] }];

export default config;
