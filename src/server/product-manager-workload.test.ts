// @vitest-environment node
import { expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("./planning", () => ({ getProjection: async () => ({ input: { today: "2026-11-30", holidays: [], items: [], people: [
  { id: "dev", name: "Developer", roles: ["member"], workDays: [1, 2, 3, 4, 5], hoursPerDay: 8, leaves: [] },
  { id: "pm", name: "Product Manager", roles: ["product_manager"], workDays: [1, 2, 3, 4, 5], hoursPerDay: 8, leaves: [] },
] }, allocation: {} }) }));
import { workloadNext2Weeks } from "./insights";
it("does not add read-only observer accounts to available delivery capacity", async () => {
  expect((await workloadNext2Weeks()).map(row => row.id)).toEqual(["dev"]);
});
