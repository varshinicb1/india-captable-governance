/**
 * Runs the stand-in for MyCA on this machine, for looking at the Books screens without the real one.
 *
 *   npx tsx scripts/fake-myca.ts [port]          (default 4010; reads our keys from http://localhost:3000)
 *   APP_URL=http://localhost:3100 npx tsx scripts/fake-myca.ts
 *
 * Then start the app with MYCA_API_URL=http://127.0.0.1:4010. Made-up figures only, kept in memory.
 */
import { FakeMyca } from "../src/test/fake-myca";

const app = process.env.APP_URL ?? "http://localhost:3000";
const fake = new FakeMyca(async () => (await fetch(`${app}/.well-known/jwks.json`)).json());
const port = Number(process.argv[2] ?? 4010);
void fake.start(port).then(() => console.log(`Fake MyCA on ${fake.url}, checking passes against ${app}`));
