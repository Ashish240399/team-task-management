import { describe, it, expect, vi, beforeEach } from "vitest";
import { render } from "@testing-library/react";

const nav = vi.hoisted(() => ({ replace: vi.fn(), params: new URLSearchParams() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: nav.replace }), useSearchParams: () => nav.params }));
import { LegacyItemRedirect } from "./legacy-item-redirect";

beforeEach(() => nav.replace.mockClear());

describe("LegacyItemRedirect", () => {
  it("sends old ?item= links to the item page, keeping the tab", () => {
    nav.params = new URLSearchParams("item=6b028c4c27aea957fd86c9ad&tab=issues");
    render(<LegacyItemRedirect />);
    expect(nav.replace).toHaveBeenCalledWith("/items/6b028c4c27aea957fd86c9ad?tab=issues");
  });
  it("ignores pages without a valid item id", () => {
    nav.params = new URLSearchParams("item=../../evil");
    render(<LegacyItemRedirect />);
    nav.params = new URLSearchParams("");
    render(<LegacyItemRedirect />);
    expect(nav.replace).not.toHaveBeenCalled();
  });
});
