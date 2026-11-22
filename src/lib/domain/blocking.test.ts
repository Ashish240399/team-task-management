import { describe, it, expect } from "vitest";
import { blockedByError } from "./blocking";

const n = (id: string, parentId: string | null = null, blockedBy: string[] = []) => ({ id, parentId, blockedBy });

describe("blockedByError (BUG-43)", () => {
  it("allows a normal chain", () => {
    expect(blockedByError("a", ["b"], [n("a"), n("b", null, ["c"]), n("c")])).toBeNull();
  });
  it("rejects self, own subtask and own parent", () => {
    const nodes = [n("t"), n("s", "t"), n("ss", "s")];
    expect(blockedByError("t", ["t"], nodes)).toMatch(/itself/);
    expect(blockedByError("t", ["s"], nodes)).toMatch(/own subtasks/);
    expect(blockedByError("t", ["ss"], nodes)).toMatch(/own subtasks/);
    expect(blockedByError("s", ["t"], nodes)).toMatch(/own parent/);
  });
  it("rejects direct and indirect loops", () => {
    expect(blockedByError("a", ["b"], [n("a"), n("b", null, ["a"])])).toMatch(/loop/);
    expect(blockedByError("a", ["b"], [n("a"), n("b", null, ["c"]), n("c", null, ["a"])])).toMatch(/loop/);
  });
  it("terminates on a pre-existing loop that doesn't involve the item", () => {
    expect(blockedByError("a", ["b"], [n("a"), n("b", null, ["c"]), n("c", null, ["b"])])).toBeNull();
  });
});
