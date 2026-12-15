import { describe, expect, it } from "vitest";
import { readWorkspace, workspaceAmount, workspaceUrl } from "../src/lib/shopping-workspace";
describe("shopping workspace storage", () => {
  it("accepts only user-openable URLs and positive prices", () => {
    expect(workspaceUrl("https://example.org/item/one")).toBe("https://example.org/item/one");
    expect(workspaceUrl("data:text/html,example")).toBeNull();
    expect(workspaceUrl("https://name@example.org/")).toBeNull();
    expect(workspaceAmount("120,55")).toBe(120.55);
    expect(workspaceAmount("0")).toBeNull();
    expect(workspaceAmount("1,000.50")).toBeNull();
  });
  it("drops duplicate, tampered, and unpriced records without mutating good data", () => {
    const row = {
      id: "test-1",
      title: "Keyboard",
      url: "https://example.org/a",
      description: "Not checked",
      currency: "TRY",
      favorite: true,
      compare: false,
      history: [
        { amount: 120, at: "2026-12-15T11:00:00Z" },
        { amount: -5, at: "2026-12-15" },
      ],
    };
    expect(
      readWorkspace(
        JSON.stringify([
          row,
          row,
          { ...row, id: "test-2", url: "javascript:void(0)" },
          { ...row, id: "test-3", history: [] },
        ]),
      ),
    ).toEqual([{ ...row, history: row.history.slice(0, 1) }]);
    expect(readWorkspace("not valid JSON")).toEqual([]);
  });
});
