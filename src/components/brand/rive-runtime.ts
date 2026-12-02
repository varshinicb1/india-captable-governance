import { Rive, RuntimeLoader } from "@rive-app/react-canvas";

/**
 * Serve the Rive engine from our own origin (scripts/copy-rive-wasm.mjs puts it in public/rive/)
 * so the strict CSP (connect-src 'self') never has to allow a CDN. No threaded build, CDN
 * fallback or replay worker: the files here are tiny and the plain build is enough.
 */
RuntimeLoader.setWasmUrl("/rive/rive.wasm");
RuntimeLoader.setWasmFallbackUrl(null);
RuntimeLoader.setWasmThreadsUrl(null);
RuntimeLoader.setReplayWorker(false);

// Our files use the classic state machine + input API on purpose; keep the console quiet about it.
Rive.suppressDeprecationWarnings = ["state-machines-param", "state-machine-inputs"];
