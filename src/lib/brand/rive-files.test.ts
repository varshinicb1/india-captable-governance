import { describe, expect, it } from "vitest";
import { availableRiveNames } from "./rive-files";

const FILES = { dhaagu: "mascot/dhaagu.riv", loader: "rive/loader.riv" };

describe("availableRiveNames", () => {
  it("lists no Rive files unless RIVE_ENABLED=1, so the free-plan splash never shows by default", () => {
    expect(availableRiveNames(FILES, undefined, () => true)).toBe("");
    expect(availableRiveNames(FILES, "", () => true)).toBe("");
    expect(availableRiveNames(FILES, "0", () => true)).toBe("");
    expect(availableRiveNames(FILES, "true", () => true)).toBe("");
  });

  it("lists only shipped files when enabled", () => {
    expect(availableRiveNames(FILES, "1", (f) => f === "rive/loader.riv")).toBe("loader");
    expect(availableRiveNames(FILES, "1", () => true)).toBe("dhaagu loader");
  });
});
