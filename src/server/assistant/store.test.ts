// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const m = vi.hoisted(() => ({ findOne: vi.fn(), findOneAndUpdate: vi.fn(), updateOne: vi.fn(), deleteOne: vi.fn(), rate: vi.fn(), create: vi.fn() }));
vi.mock("./models", () => ({ AssistantConversation: m, AssistantRateLimit: { findOneAndUpdate: m.rate } }));
vi.mock("@/server/db", () => ({ connectDb: vi.fn() }));
import { acquireConversation, saveReply, releaseConversation, deleteConversation, consumeRateLimit } from "./store";
const identity = { userId: "admin-a", sessionHash: "session-a" };
const id = "123456789012345678901234";
beforeEach(() => { vi.resetAllMocks(); m.findOne.mockReturnValue({ lean: vi.fn().mockResolvedValue(null) }); });

it("scopes conversation leases to the Admin, session, expiry and turn limit", async () => {
  m.findOneAndUpdate.mockResolvedValue(null);
  await expect(acquireConversation(identity, id)).rejects.toMatchObject({ status: 404 });
  expect(m.findOneAndUpdate).toHaveBeenCalledWith(expect.objectContaining({ _id: id, ownerId: "admin-a", sessionHash: "session-a", turns: { $lt: 20 }, expiresAt: { $gt: expect.any(Date) }, leaseUntil: { $lte: expect.any(Date) } }), expect.anything(), expect.anything());
});
it("does not overwrite a concurrent lease or exceed the conversation limit", async () => {
  m.findOneAndUpdate.mockResolvedValue(null);
  m.findOne.mockReturnValue({ lean: vi.fn().mockResolvedValue({ turns: 2 }) });
  await expect(acquireConversation(identity, id)).rejects.toMatchObject({ status: 409 });
  m.findOne.mockReturnValue({ lean: vi.fn().mockResolvedValue({ turns: 20 }) });
  await expect(acquireConversation(identity, id)).rejects.toThrow(/new conversation/i);
});
it("commits a user/reply pair only under its own active lease", async () => {
  m.updateOne.mockResolvedValue({ modifiedCount: 0 });
  await expect(saveReply(identity, id, "lease-a", "hello", { text: "Hi", handoffs: [] })).rejects.toMatchObject({ status: 409 });
  expect(m.updateOne).toHaveBeenCalledWith(expect.objectContaining({ _id: id, ownerId: "admin-a", sessionHash: "session-a", leaseId: "lease-a", leaseUntil: { $gt: expect.any(Date) } }), expect.objectContaining({ $inc: { turns: 1 }, $push: { messages: { $each: [{ role: "user", text: "hello", handoffs: [] }, { role: "assistant", text: "Hi", handoffs: [] }] } } }));
});
it("releases only its own lease after failure and blocks deletion during a response", async () => {
  await releaseConversation(identity, id, "lease-a");
  expect(m.updateOne).toHaveBeenCalledWith(expect.objectContaining({ leaseId: "lease-a", ownerId: "admin-a" }), expect.anything());
  m.deleteOne.mockResolvedValue({ deletedCount: 0 });
  await expect(deleteConversation(identity, id)).rejects.toMatchObject({ status: 409 });
  expect(m.deleteOne).toHaveBeenCalledWith(expect.objectContaining({ sessionHash: "session-a", leaseUntil: { $lte: expect.any(Date) } }));
});
it("uses a persistent atomic request budget and reports an exhausted bucket", async () => {
  m.rate.mockRejectedValue({ code: 11000 });
  await expect(consumeRateLimit(identity)).rejects.toMatchObject({ status: 429 });
  expect(m.rate).toHaveBeenCalledWith(expect.objectContaining({ count: { $lt: 10 } }), expect.objectContaining({ $inc: { count: 1 } }), expect.objectContaining({ upsert: true }));
});
