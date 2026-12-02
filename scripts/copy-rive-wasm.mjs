// Copies the Rive engine that matches the installed runtime into public/rive/, so it is served
// from our own origin. Runs before dev and build; the copy is git-ignored.
import { copyFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const src = path.join(path.dirname(require.resolve("@rive-app/canvas/package.json")), "rive.wasm");
mkdirSync("public/rive", { recursive: true });
copyFileSync(src, "public/rive/rive.wasm");
