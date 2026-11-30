import { expect, it } from "vitest";
import { userSchema, userUpdateSchema } from "./validation";

const input = { name: "Product Manager", username: "product.manager", password: "test-password-123", capacityHoursPerDay: 8 };
it("accepts a standalone Product Manager login", () => {
  expect(userSchema.safeParse({ ...input, roles: ["product_manager"] }).success).toBe(true);
  expect(userUpdateSchema.safeParse({ ...input, roles: ["product_manager"] }).success).toBe(true);
});
it.each(["member", "qa", "admin"])("rejects combining Product Manager with %s", role => {
  expect(userSchema.safeParse({ ...input, roles: ["product_manager", role] }).success).toBe(false);
});
