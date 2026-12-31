import { describe, expect, test } from "vitest";
import { trimLog } from "./logs";

describe("trimLog", () => {
  test("keeps only the last N lines of a long log", () => {
    expect(trimLog("a\nb\nc\nd", 2)).toBe("c\nd");
  });

  test("returns a short log unchanged", () => {
    expect(trimLog("a\nb", 5)).toBe("a\nb");
  });

  test("returns empty string when maxLines is 0 or negative", () => {
    expect(trimLog("a\nb", 0)).toBe("");
    expect(trimLog("a\nb", -1)).toBe("");
  });

  test("handles an empty log", () => {
    expect(trimLog("", 3)).toBe("");
  });
});
