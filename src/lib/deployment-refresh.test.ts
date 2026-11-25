// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";
import { refreshDeployment, refreshUrl, shouldAutoRefresh } from "./deployment-refresh";

afterEach(() => vi.useRealTimers());

it("preserves the current route, filters and hash while bypassing an old page response", () => {
  expect(refreshUrl("https://teamtrack.example/projects?status=active&owner=me#sprints", "build-b"))
    .toBe("https://teamtrack.example/projects?status=active&owner=me&_tt_build=build-b#sprints");
  expect(refreshUrl("https://teamtrack.example/projects?_tt_build=build-a#sprints", "build-b"))
    .toBe("https://teamtrack.example/projects?_tt_build=build-b#sprints");
});

it("prevents an automatic reload loop even if session storage is blocked", () => {
  const location = { href: "https://teamtrack.example/projects?_tt_build=build-b" };
  const browser = { location, get sessionStorage(): never { throw new Error("blocked"); } };
  expect(shouldAutoRefresh("build-b", browser)).toBe(false);
  expect(shouldAutoRefresh("build-c", browser)).toBe(true);
  expect(shouldAutoRefresh("build-b", { location: { href: "https://teamtrack.example/projects" }, sessionStorage: { getItem: () => "build-b" } })).toBe(false);
});

it("removes only TeamTrack build assets and navigates after cleanup without changing sessions", async () => {
  const removed: string[] = [];
  let target = "";
  const stored = new Map<string, string>();
  await refreshDeployment("build-b", {
    location: { href: "https://teamtrack.example/projects#sprints", replace: url => { target = url; } },
    sessionStorage: { setItem: (key, value) => { stored.set(key, value); } },
    caches: { keys: async () => ["teamtrack-v1", "teamtrack-v2", "another-app"], open: async name => ({ keys: async () => [new Request(`https://teamtrack.example/_next/static/${name}.js`)], delete: async request => { removed.push((request as Request).url); return true; } }) },
  });
  expect(removed).toEqual(["https://teamtrack.example/_next/static/teamtrack-v1.js", "https://teamtrack.example/_next/static/teamtrack-v2.js"]);
  expect(target).toBe("https://teamtrack.example/projects?_tt_build=build-b#sprints");
  expect([...stored.values()]).toEqual(["build-b"]);
});

it("still refreshes when browser storage or cache access fails", async () => {
  let target = "";
  await refreshDeployment("build-b", {
    location: { href: "https://teamtrack.example/login", replace: url => { target = url; } },
    get sessionStorage(): never { throw new Error("blocked"); },
    caches: { keys: async () => { throw new Error("blocked"); }, open: async () => { throw new Error("blocked"); } },
  });
  expect(target).toBe("https://teamtrack.example/login?_tt_build=build-b");
});

it("preserves the installed offline shell while removing cached build assets", async () => {
  const app = new Map([
    ["https://teamtrack.example/offline.html", "offline-page"],
    ["https://teamtrack.example/icon.svg", "icon"],
    ["https://teamtrack.example/_next/static/old-build.js", "old-script"],
  ]);
  const stores = new Map([["teamtrack-v1", app], ["another-app", new Map([["https://teamtrack.example/_next/static/keep.js", "other-script"]])]]);
  const caches = {
    keys: async () => [...stores.keys()],
    delete: async (name: string) => stores.delete(name),
    open: async (name: string) => ({ keys: async () => [...stores.get(name)!.keys()].map(url => new Request(url)), delete: async (request: Request) => stores.get(name)!.delete(request.url) }),
  };
  await refreshDeployment("build-b", { location: { href: "https://teamtrack.example/projects", replace: () => {} }, caches });
  expect(stores.get("teamtrack-v1")?.get("https://teamtrack.example/offline.html")).toBe("offline-page");
  expect(app.get("https://teamtrack.example/icon.svg")).toBe("icon");
  expect(app.has("https://teamtrack.example/_next/static/old-build.js")).toBe(false);
  expect(stores.get("another-app")?.get("https://teamtrack.example/_next/static/keep.js")).toBe("other-script");
});

it("does not let a stuck cache cleanup prevent the requested refresh", async () => {
  vi.useFakeTimers();
  let target = "";
  const refreshing = refreshDeployment("build-b", {
    location: { href: "https://teamtrack.example/projects", replace: url => { target = url; } },
    caches: { keys: () => new Promise<string[]>(() => {}), open: async () => { throw new Error("unreachable"); } },
  });
  await vi.advanceTimersByTimeAsync(1500);
  await refreshing;
  expect(target).toBe("https://teamtrack.example/projects?_tt_build=build-b");
});
