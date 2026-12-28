import { describe, expect, it } from "vitest";
import { sanitizeMemberInput } from "./store";

describe("a person on the org chart", () => {
  const person = { fullName: "Asha Rao", role: "director", din: "", pan: "", email: "" };
  const refused = (over: object) => {
    const r = sanitizeMemberInput({ ...person, ...over });
    return "refused" in r ? Object.keys(r.refused) : [];
  };
  it("is turned down at the field that is wrong", () => {
    expect(refused({ fullName: "A" })).toEqual(["fullName"]);
    expect(refused({ din: "123" })).toEqual(["din"]);
    expect(refused({ pan: "ABC" })).toEqual(["pan"]);
    expect(refused({ email: "asha" })).toEqual(["email"]);
    expect(refused({ din: "123", pan: "ABC" })).toEqual(["din", "pan"]);
  });
  it("is kept when everything is right", () => expect(refused({})).toEqual([]));
});
