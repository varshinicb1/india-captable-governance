/**
 * Server-side stand-in for @rive-app/react-canvas and lottie-web in the Cloudflare Worker build.
 * Both only ever run in the browser: Rive renders after a client-only check of <body data-rive>
 * (server snapshot is false) and Lottie's player loads inside an effect. Aliasing them here keeps
 * about 600 KB (raw) out of the Worker, which is near the free plan's 3 MiB limit.
 */
const noop = () => {};
export const RuntimeLoader = { setWasmUrl: noop, setWasmFallbackUrl: noop, setWasmThreadsUrl: noop, setReplayWorker: noop };
export const Rive = { suppressDeprecationWarnings: [] as string[] };
export function useRive() {
  return { rive: null, RiveComponent: () => null };
}
const lottie = { loadAnimation: () => { throw new Error("Lottie runs in the browser only."); } };
export default lottie;
