/**
 * Server-side stand-in for docx, jspdf and html-to-image in the Cloudflare Worker build.
 * Exports only run in the browser; aliasing them here keeps ~400 KB out of the Worker bundle.
 */
function unavailable(): never {
  throw new Error("Document export runs in the browser only.");
}
export const toCanvas = unavailable;
export const toPng = unavailable;
export class jsPDF {
  constructor() {
    unavailable();
  }
}
const stub = {};
export default stub;
