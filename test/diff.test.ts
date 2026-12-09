import { describe, expect, it } from "vitest";
import { changedParts } from "@/lib/diff";

const marked = (a: string, b: string) => changedParts(a, b).filter((p) => p.changed).map((p) => p.text);

describe("changedParts", () => {
  it("marks what only the skill wrote, not small words", () => {
    expect(marked("Enter an email like name@example.com.", "Please enter a valid email address.")).toEqual(["like name@example.com."]);
  });
  it("keeps the text whole", () => {
    const a = "We couldn't save your details. Cause not confirmed.";
    expect(changedParts(a, "Something went wrong on our end.").map((p) => p.text).join("")).toBe(a);
  });
  it("marks nothing when the whole line is different", () => {
    expect(marked("Use at least 8 characters for your password.", "Password is too short.")).toEqual([]);
  });
  it("marks nothing when both say the same", () => {
    expect(marked("Password is too short.", "password is too short")).toEqual([]);
  });
});
