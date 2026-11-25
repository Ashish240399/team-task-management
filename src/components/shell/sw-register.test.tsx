import { render, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ServiceWorkerRegister } from "./sw-register";

afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

it("checks the worker without reusing an older HTTP-cached script", async () => {
  vi.stubEnv("NODE_ENV", "production");
  const register = vi.fn().mockResolvedValue({});
  const previous = Object.getOwnPropertyDescriptor(navigator, "serviceWorker");
  Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: { register } });
  try {
    render(<ServiceWorkerRegister />);
    await waitFor(() => expect(register).toHaveBeenCalledWith("/sw.js", { updateViaCache: "none" }));
  } finally {
    if (previous) Object.defineProperty(navigator, "serviceWorker", previous);
    else Reflect.deleteProperty(navigator, "serviceWorker");
  }
});
