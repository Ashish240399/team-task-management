import { describe, it, expect } from "vitest";
import { Types } from "mongoose";
import { serialize } from "./serialize";

describe("serialize", () => {
  it("turns _id into id, ObjectIds into strings, Dates into ISO strings, drops __v", () => {
    const id = new Types.ObjectId();
    const other = new Types.ObjectId();
    const at = new Date("2026-11-21T10:00:00Z");
    expect(
      serialize({ _id: id, __v: 0, ownerId: other, memberIds: [other], at, nested: { _id: other, n: 1 }, empty: null }),
    ).toEqual({
      id: id.toString(),
      ownerId: other.toString(),
      memberIds: [other.toString()],
      at: "2026-11-21T10:00:00.000Z",
      nested: { id: other.toString(), n: 1 },
      empty: null,
    });
  });
  it("works on arrays", () => {
    const id = new Types.ObjectId();
    expect(serialize([{ _id: id }])).toEqual([{ id: id.toString() }]);
  });
});
