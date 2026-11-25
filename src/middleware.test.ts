// @vitest-environment node
import { expect, it } from "vitest";
import { NextRequest } from "next/server";
import { middleware } from "./middleware";

it("lets a signed-out or expired session check the public app version", () => {
  expect(middleware(new NextRequest("https://teamtrack.example/api/app-version")).status).toBe(200);
  expect(middleware(new NextRequest("https://teamtrack.example/projects")).status).toBe(307);
});
