// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const m = vi.hoisted(() => ({ findOne: vi.fn(), findOneAndUpdate: vi.fn(), create: vi.fn(), updateOne: vi.fn(), deleteMany: vi.fn() }));
vi.mock("./models", () => ({ AssistantCommand: m }));
vi.mock("@/server/db", () => ({ connectDb: vi.fn() }));
import { commandRepository } from "./command-repository";
const identity = { userId: "admin", sessionHash: "session" };
beforeEach(() => vi.resetAllMocks());
it("atomically claims only the exact owned, unexpired ready revision", async () => {
  m.findOneAndUpdate.mockReturnValue({ lean: async () => null });
  expect(await commandRepository.claim(identity, "conversation", "command", 3)).toBeNull();
  expect(m.findOneAndUpdate).toHaveBeenCalledWith(expect.objectContaining({ _id: "command", ownerId: "admin", sessionHash: "session", conversationId: "conversation", "command.revision": 3, "command.status": "ready", "command.expiresAt": { $gt: expect.any(String) } }), { $set: { "command.status": "running" } }, { new: true });
});
it("never finishes a command unless the running claim is still owned", async () => {
  m.updateOne.mockResolvedValue({ modifiedCount: 0 });
  await expect(commandRepository.finish(identity, { id: "command", conversationId: "conversation", status: "succeeded" } as never)).rejects.toMatchObject({ status: 409 });
  expect(m.updateOne).toHaveBeenCalledWith(expect.objectContaining({ _id: "command", "command.status": "running", sessionHash: "session" }), expect.anything());
});
