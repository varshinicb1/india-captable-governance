import { describe, expect, it } from "vitest";
import { contrastRatio, ensureContrastOnWhite, hexToHsl, normalizeHex } from "./color";
import { analyzeColorCounts, analyzePixels, hexesFromSvgDataUrl } from "./palette";
import { checkCin, checkGstin, checkPan, checkUdyam, gstinCheckDigit, panFromGstin, section12Checklist } from "./india-ids";
import { defaultDesign, placeFromAddress, resolveMark, resolveSignatory, resolveSigners, sanitizeDesign, TEMPLATES, TEMPLATE_IDS } from "./design";

function pixels(colors: Array<[number, number, number, number, number]>): Uint8ClampedArray {
  const out: number[] = [];
  for (const [r, g, b, a, n] of colors) for (let i = 0; i < n; i += 1) out.push(r, g, b, a);
  return new Uint8ClampedArray(out);
}

describe("colour maths", () => {
  it("normalises short hex and measures contrast", () => {
    expect(normalizeHex("#FA0")).toBe("#ffaa00");
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 0);
  });

  it("deepens light brand colours until text is readable on paper", () => {
    const safe = ensureContrastOnWhite("#ffcc33");
    expect(contrastRatio(safe, "#ffffff")).toBeGreaterThanOrEqual(4.5);
    expect(Math.abs(hexToHsl(safe).h - hexToHsl("#ffcc33").h)).toBeLessThan(6);
  });
});

describe("logo colour extraction", () => {
  it("ignores transparent and white background and finds the brand colour", () => {
    const data = pixels([
      [255, 255, 255, 255, 600], // paper background
      [0, 0, 0, 0, 900], // transparent
      [4, 120, 87, 255, 300], // emerald mark
      [167, 243, 208, 255, 60], // mint detail
    ]);
    const a = analyzePixels(data);
    expect(a.monochrome).toBe(false);
    const p = a.suggestions[0]!.palette;
    expect(hexToHsl(p.primary).h).toBeGreaterThan(140);
    expect(hexToHsl(p.primary).h).toBeLessThan(175);
    expect(a.suggestions.length).toBeGreaterThanOrEqual(4);
  });

  it("picks a second colour with a different hue when the logo has one", () => {
    const a = analyzeColorCounts([
      { hex: "#d9731f", count: 50 },
      { hex: "#1f3a5f", count: 30 },
      { hex: "#ffffff", count: 200 },
    ]);
    const p = a.suggestions[0]!.palette;
    expect(p.primary).toMatch(/^#d|^#c|^#e/);
    expect(hexToHsl(p.secondary).h).toBeGreaterThan(190);
    expect(a.suggestions.some((s) => s.id === "swap")).toBe(true);
  });

  it("treats a black-and-white logo as monochrome and adds a warm accent", () => {
    const a = analyzeColorCounts([
      { hex: "#111111", count: 80 },
      { hex: "#ffffff", count: 200 },
    ]);
    expect(a.monochrome).toBe(true);
    expect(a.suggestions[0]!.palette.secondary).toBe("#b8955a");
  });

  it("reads colours straight from SVG markup", () => {
    const svg = `data:image/svg+xml;utf8,${encodeURIComponent('<svg><rect fill="#047857"/><path stroke="#A7F3D0"/></svg>')}`;
    expect(hexesFromSvgDataUrl(svg)).toEqual(["#047857", "#a7f3d0"]);
  });
});

describe("Indian registration numbers", () => {
  it("validates a GSTIN including its check digit", () => {
    expect(gstinCheckDigit("27AAPFU0939F1Z")).toBe("V");
    expect(checkGstin("27AAPFU0939F1ZV")).toEqual({ status: "ok", note: "Maharashtra" });
    expect(checkGstin("27AAPFU0939F1ZA").status).toBe("warn");
    expect(checkGstin("27AAPFU0939").status).toBe("error");
    expect(panFromGstin("27AAPFU0939F1ZV")).toBe("AAPFU0939F");
  });

  it("explains a CIN", () => {
    const res = checkCin("U62013KA2026PTC198421");
    expect(res.status).toBe("ok");
    expect(res.status === "ok" && res.note).toContain("Private company");
    expect(res.status === "ok" && res.note).toContain("Karnataka");
    expect(checkCin("X123").status).toBe("error");
  });

  it("checks PAN and Udyam formats", () => {
    expect(checkPan("AABCM1234F")).toEqual({ status: "ok", note: "Company" });
    expect(checkUdyam("UDYAM-KA-03-0012345").status).toBe("ok");
    expect(checkUdyam("UDYAM-123").status).toBe("error");
  });

  it("lists what Section 12(3)(c) still needs", () => {
    const items = section12Checklist({
      companyName: "Acme Private Limited",
      registeredAddress: "",
      cin: "U62013KA2026PTC198421",
      phone: "+91 80 4123 9800",
      email: "legal@acme.in",
      website: "",
    });
    expect(items.filter((i) => !i.done).map((i) => i.label)).toEqual(["Registered office address", "Website"]);
  });
});

describe("design settings", () => {
  it("has a description for every template", () => {
    expect(TEMPLATES.map((t) => t.id).sort()).toEqual([...TEMPLATE_IDS].sort());
  });

  it("derives a fresh design's colours from an SVG logo", () => {
    const svg = `data:image/svg+xml;utf8,${encodeURIComponent('<svg><rect fill="#0f172a"/><path fill="#38bdf8"/></svg>')}`;
    const d = defaultDesign("#047857", "modern", svg);
    expect(d.paletteSource).toBe("logo");
    expect(hexToHsl(d.palette.primary).h).toBeGreaterThan(180);
  });

  it("drops unsafe or malformed input", () => {
    const d = sanitizeDesign({
      palette: { primary: "red", secondary: "#123456" },
      font: "comic-sans",
      signatureDataUrl: "javascript:alert(1)",
      showIds: { pan: true, evil: true },
      pan: "aabcm1234fXXXX",
    });
    expect(d.palette.primary).toMatch(/^#[0-9a-f]{6}$/);
    expect(d.palette.secondary).toBe("#123456");
    expect(d.font).toBe("editorial");
    expect(d.signatureDataUrl).toBeNull();
    expect(d.showIds.pan).toBe(true);
    expect("evil" in d.showIds).toBe(false);
    expect(d.pan).toBe("AABCM1234F");
  });
});

describe("signatories and seals", () => {
  const png = "data:image/png;base64,iVBORw0KGgo=";
  it("keeps valid signatories, drops unsafe signature images and picks the default", () => {
    const d = sanitizeDesign({
      signatories: [
        { id: "a", name: "Aarav", title: "Director", signatureDataUrl: png },
        { id: "b", name: "Ananya", title: "Company Secretary", signatureDataUrl: "data:image/svg+xml,<svg onload=alert(1)>" },
      ],
      defaultSignatoryId: "b",
      sealStyle: "emboss",
      sealInk: "stamp",
    });
    expect(d.signatories).toHaveLength(2);
    expect(d.signatories[1]!.signatureDataUrl).toBeNull();
    expect(d.defaultSignatoryId).toBe("b");
    expect(d.sealStyle).toBe("emboss");
    expect(d.sealInk).toBe("blue");
    expect(resolveSignatory(d, { signatoryName: "x", signatoryTitle: "y" }).name).toBe("Ananya");
    expect(resolveSignatory(d, { signatoryName: "x", signatoryTitle: "y" }, "a").name).toBe("Aarav");
  });

  it("falls back to the single legacy signatory", () => {
    const d = sanitizeDesign({});
    expect(resolveSignatory(d, { signatoryName: "Managing Director", signatoryTitle: "Director" })).toMatchObject({ name: "Managing Director", title: "Director" });
  });
});

describe("seal wording and office stamps", () => {
  it("keeps seal edits within safe limits", () => {
    const d = sanitizeDesign({ sealLogoScale: 999, sealName: "  Acme  ", sealRole: "", sealStyle: "oval" });
    expect(d.sealLogoScale).toBe(140);
    expect(d.sealName).toBe("Acme");
    expect(d.sealRole).toBe("Authorised Signatory");
    expect(d.sealStyle).toBe("oval");
    expect(sanitizeDesign({ sealLogoScale: "big" }).sealLogoScale).toBe(100);
  });

  it("only accepts known office stamps and applies edits", () => {
    expect(sanitizeDesign({ markId: "<script>" }).markId).toBeNull();
    const paid = sanitizeDesign({ markId: "paid", markInk: "green" });
    expect(resolveMark(paid)).toMatchObject({ label: "PAID", shape: "dated", color: "#1f7a4a" });
    const edited = sanitizeDesign({ markId: "confidential", markLabel: "secret", markInk: "black" });
    expect(resolveMark(edited)).toMatchObject({ label: "SECRET", shape: "word" });
    expect(resolveMark(sanitizeDesign({}))).toBeNull();
  });
});

describe("emblem layout and watermark style", () => {
  it("starts emblem letterheads with the upright colour watermark", () => {
    expect(defaultDesign("#3aa0d8", "emblem").watermarkStyle).toBe("centred");
    expect(defaultDesign("#3aa0d8", "executive").watermarkStyle).toBe("diagonal");
  });
  it("keeps watermark settings inside safe bounds", () => {
    const d = sanitizeDesign({ watermarkStyle: "sideways", watermarkScale: 400 }, "#3aa0d8", "executive");
    expect(d.watermarkStyle).toBe("diagonal");
    expect(d.watermarkScale).toBe(80);
    expect(sanitizeDesign({ watermarkStyle: "centred", watermarkScale: 5 }).watermarkScale).toBe(30);
  });
});

describe("letterhead builder controls", () => {
  const png = "data:image/png;base64,iVBORw0KGgo=";
  it("clamps seal and stamp placement and falls back to the default spot", () => {
    const d = sanitizeDesign({ sealPlace: { x: 9999, y: -9999, scale: 5, rotate: 400 }, markPlace: "nonsense" });
    expect(d.sealPlace).toEqual({ x: 220, y: -160, scale: 50, rotate: 45 });
    expect(d.markPlace).toEqual({ x: 0, y: 0, scale: 100, rotate: 0 });
  });

  it("keeps company-name styling within range and only real colours", () => {
    const d = sanitizeDesign({ nameColor: "red;}</style>", nameScale: 500, nameWeight: 650, nameTracking: -99 });
    expect(d.nameColor).toBe("");
    expect(d.nameScale).toBe(160);
    expect(d.nameWeight).toBe(0);
    expect(d.nameTracking).toBe(-5);
    expect(sanitizeDesign({ nameColor: "#0A6", nameWeight: 800 })).toMatchObject({ nameColor: "#00aa66", nameWeight: 800 });
  });

  it("orders signature blocks, drops unknown or repeated signers, and caps them", () => {
    const sigs = ["a", "b", "c", "d", "e"].map((id) => ({ id, name: id.toUpperCase(), title: "Director", signatureDataUrl: png, scale: 999 }));
    const d = sanitizeDesign({ signatories: sigs, signerIds: ["c", "zz", "a", "c", "b", "d", "e"] });
    expect(d.signerIds).toEqual(["c", "a", "b", "d"]);
    expect(d.signatories[0]!.scale).toBe(200);
    expect(resolveSigners(d, { signatoryName: "", signatoryTitle: "" }).map((s) => s.id)).toEqual(["c", "a", "b", "d"]);
    // A document that names one signer gets just that person.
    expect(resolveSigners(d, { signatoryName: "", signatoryTitle: "" }, "e").map((s) => s.id)).toEqual(["e"]);
  });

  it("falls back to the default signatory when nobody is picked", () => {
    const d = sanitizeDesign({ signatories: [{ id: "a", name: "A", title: "Director" }] });
    expect(resolveSigners(d, { signatoryName: "", signatoryTitle: "" }).map((s) => s.id)).toEqual(["a"]);
    expect(d.signatories[0]!.scale).toBe(100);
  });

  it("offers the six new layouts", () => {
    for (const id of ["crest", "banner", "ledger", "rail", "duotone", "formal"]) expect(TEMPLATE_IDS).toContain(id);
    expect(TEMPLATES).toHaveLength(TEMPLATE_IDS.length);
  });

  it("reads the place from the registered office", () => {
    expect(placeFromAddress("606, Gowra Fountainhead, Madhapur, Hyderabad, Telangana 500081, India")).toBe("Hyderabad");
  });
});
