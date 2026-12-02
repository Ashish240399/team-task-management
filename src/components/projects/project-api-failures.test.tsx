import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
const m = vi.hoisted(() => ({ fetch: vi.fn() }));
vi.mock("@/lib/api-client", () => ({ authenticatedFetch: m.fetch }));
import { ProjectApiFailures } from "./project-api-failures";

const row = (id: string, overrides: Record<string, unknown> = {}) => ({
  id, environment: "staging", occurredAt: "2026-12-02T10:40:12.345Z", durationMs: 184, method: "POST", route: "/api/orders/:id/confirm",
  statusCode: 502, completedAt: null, expiresAt: "2026-12-16T10:40:12.345Z", ...overrides,
});
const page = (items: unknown[], nextCursor: string | null = null, environments = ["production", "staging"]) => ({ items, environments, nextCursor });
const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });

/** Answers each URL from `routes`; a function value lets a test hold a response back. */
let routes: Record<string, () => Promise<Response> | Response>;
beforeEach(() => {
  vi.clearAllMocks();
  routes = {};
  m.fetch.mockImplementation(async (url: string, init?: RequestInit) => {
    const handler = init?.method && init.method !== "GET" ? routes[`${init.method} ${url}`] : routes[url];
    if (!handler) throw new Error(`unexpected fetch ${url}`);
    return handler();
  });
});
const deferred = () => { let resolve!: (r: Response) => void; const promise = new Promise<Response>((r) => { resolve = r; }); return { promise, resolve }; };
const LIST = "/api/projects/p/api-failures?status=open";

it("shows a loading state, then one row per failure with environment, route, status, time and duration", async () => {
  const held = deferred();
  routes[LIST] = () => held.promise;
  render(<ProjectApiFailures projectId="p" />);
  expect(screen.getByText("Loading API failures…")).toBeInTheDocument();
  await act(async () => held.resolve(ok(page([row("a"), row("b", { environment: "production", method: "GET", route: "/health", statusCode: 404, durationMs: 1250 })]))));
  const rows = screen.getAllByRole("button", { name: /Open details/ });
  expect(rows).toHaveLength(2);
  expect(within(rows[0]).getByText("staging")).toBeInTheDocument();
  expect(within(rows[0]).getByText("POST /api/orders/:id/confirm")).toBeInTheDocument();
  expect(within(rows[0]).getByText("502")).toBeInTheDocument();
  expect(within(rows[0]).getByText("2 Dec 16:10")).toBeInTheDocument(); // app display timezone (IST)
  expect(within(rows[0]).getByText("184 ms")).toBeInTheDocument();
  expect(within(rows[1]).getByText("1,250 ms")).toBeInTheDocument();
  expect(m.fetch).toHaveBeenCalledWith(LIST, expect.objectContaining({ cache: "no-store" }));
});

it("shows an empty state for each filter", async () => {
  routes[LIST] = () => ok(page([]));
  routes["/api/projects/p/api-failures?status=completed"] = () => ok(page([]));
  render(<ProjectApiFailures projectId="p" />);
  expect(await screen.findByText("No open API failures.")).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Completed" }));
  expect(await screen.findByText("No completed API failures.")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Completed" })).toHaveAttribute("aria-pressed", "true");
});

it("reports a failed read and retries it", async () => {
  routes[LIST] = () => new Response("{}", { status: 500 });
  render(<ProjectApiFailures projectId="p" />);
  expect(await screen.findByText("Could not load API failures.")).toBeInTheDocument();
  routes[LIST] = () => ok(page([row("a")]));
  await userEvent.click(screen.getByRole("button", { name: "Retry" }));
  expect(await screen.findByRole("button", { name: /Open details/ })).toBeInTheDocument();
});

it("filters by environment and resets paging", async () => {
  routes[LIST] = () => ok(page([row("a")], "next-1"));
  routes["/api/projects/p/api-failures?status=open&environment=production"] = () => ok(page([row("p", { environment: "production" })]));
  render(<ProjectApiFailures projectId="p" />);
  await screen.findByRole("button", { name: "Load more" });
  await userEvent.click(screen.getByRole("combobox", { name: "Environment" }));
  expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["All environments", "production", "staging"]);
  await userEvent.click(screen.getByRole("option", { name: "production" }));
  await waitFor(() => expect(screen.getAllByRole("button", { name: /Open details/ })).toHaveLength(1));
  expect(within(screen.getByRole("button", { name: /Open details/ })).getByText("production")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Load more" })).not.toBeInTheDocument();
});

it("appends the next page with Load more and hides it on the last page", async () => {
  routes[LIST] = () => ok(page([row("a")], "c1"));
  routes[`${LIST}&cursor=c1`] = () => ok(page([row("b")]));
  render(<ProjectApiFailures projectId="p" />);
  await userEvent.click(await screen.findByRole("button", { name: "Load more" }));
  await waitFor(() => expect(screen.getAllByRole("button", { name: /Open details/ })).toHaveLength(2));
  expect(screen.queryByRole("button", { name: "Load more" })).not.toBeInTheDocument();
});

it("ignores a list response that arrives after the filter changed", async () => {
  const slowOpen = deferred();
  routes[LIST] = () => slowOpen.promise;
  routes["/api/projects/p/api-failures?status=completed"] = () => ok(page([row("done", { route: "/done", completedAt: "2026-12-02T11:00:00.000Z" })]));
  render(<ProjectApiFailures projectId="p" />);
  await userEvent.click(screen.getByRole("button", { name: "Completed" }));
  await screen.findByText("POST /done");
  await act(async () => slowOpen.resolve(ok(page([row("stale", { route: "/stale" })]))));
  expect(screen.queryByText("POST /stale")).not.toBeInTheDocument();
  expect(screen.getByText("POST /done")).toBeInTheDocument();
});

it("opens details with request ID, UTC time, deletion time and JSON bodies as literal text", async () => {
  routes[LIST] = () => ok(page([row("a")]));
  routes["/api/projects/p/api-failures/a"] = () => ok({ ...row("a"), requestId: "req_7dd95f", requestBody: { note: "<b>bold</b>" }, responseBody: null });
  render(<ProjectApiFailures projectId="p" />);
  await userEvent.click(await screen.findByRole("button", { name: /Open details/ }));
  const dialog = await screen.findByRole("dialog");
  expect(await within(dialog).findByText("req_7dd95f")).toBeInTheDocument();
  expect(within(dialog).getByText("2026-12-02T10:40:12.345Z")).toBeInTheDocument();
  expect(within(dialog).getByText(/Deleted after 16 Dec 16:10/)).toBeInTheDocument();
  const requestBody = within(dialog).getByLabelText("Request body");
  expect(requestBody.textContent).toBe(JSON.stringify({ note: "<b>bold</b>" }, null, 2));
  expect(requestBody.querySelector("b")).toBeNull();
  expect(within(dialog).getByLabelText("Response body").textContent).toBe("null");
});

it("shows Body unavailable for omitted bodies and no request ID row when none was sent", async () => {
  routes[LIST] = () => ok(page([row("a")]));
  routes["/api/projects/p/api-failures/a"] = () => ok(row("a"));
  render(<ProjectApiFailures projectId="p" />);
  await userEvent.click(await screen.findByRole("button", { name: /Open details/ }));
  const dialog = await screen.findByRole("dialog");
  expect(await within(dialog).findAllByText("Body unavailable")).toHaveLength(2);
  expect(within(dialog).queryByText("Request ID")).not.toBeInTheDocument();
});

it("shows only the most recently selected failure and clears details on close", async () => {
  const slowA = deferred();
  routes[LIST] = () => ok(page([row("a", { route: "/a" }), row("b", { route: "/b" })]));
  routes["/api/projects/p/api-failures/a"] = () => slowA.promise;
  routes["/api/projects/p/api-failures/b"] = () => ok({ ...row("b", { route: "/b" }), requestId: "req_b" });
  render(<ProjectApiFailures projectId="p" />);
  const [a, b] = await screen.findAllByRole("button", { name: /Open details/ });
  await userEvent.click(a);
  await screen.findByRole("dialog");
  await userEvent.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  await userEvent.click(b);
  const dialog = await screen.findByRole("dialog");
  expect(await within(dialog).findByText("req_b")).toBeInTheDocument();
  await act(async () => slowA.resolve(ok({ ...row("a", { route: "/a" }), requestId: "req_a" })));
  expect(within(dialog).queryByText("req_a")).not.toBeInTheDocument();
  expect(within(dialog).getByText("req_b")).toBeInTheDocument();
});

it("reports a failed detail read inside the dialog", async () => {
  routes[LIST] = () => ok(page([row("a")]));
  routes["/api/projects/p/api-failures/a"] = () => new Response("{}", { status: 404 });
  render(<ProjectApiFailures projectId="p" />);
  await userEvent.click(await screen.findByRole("button", { name: /Open details/ }));
  expect(await within(await screen.findByRole("dialog")).findByText("This failure is no longer available.")).toBeInTheDocument();
});

it("names each row with its environment and time so similar rows stay distinguishable", async () => {
  routes[LIST] = () => ok(page([row("a"), row("b", { environment: "production", occurredAt: "2026-12-02T11:40:12.345Z" })]));
  render(<ProjectApiFailures projectId="p" />);
  const [a, b] = await screen.findAllByRole("button", { name: /Open details/ });
  expect(a).toHaveAccessibleName("Open details for POST /api/orders/:id/confirm, status 502, staging, 2 Dec 16:10");
  expect(b).toHaveAccessibleName("Open details for POST /api/orders/:id/confirm, status 502, production, 2 Dec 17:10");
});

describe("Mark completed", () => {
  const DETAIL = "/api/projects/p/api-failures/a";
  const completion = { completedAt: "2026-12-02T12:00:00.000Z", expiresAt: "2026-12-05T12:00:00.000Z" };
  const openDetail = async () => {
    await userEvent.click(await screen.findByRole("button", { name: /Open details/ }));
    return screen.findByRole("dialog");
  };

  it("completes an open failure, refreshes the list and shows the new deletion time", async () => {
    let listCalls = 0;
    routes[LIST] = () => ok(page(listCalls++ === 0 ? [row("a")] : []));
    routes[DETAIL] = () => ok(row("a"));
    const held = deferred();
    routes[`PATCH ${DETAIL}`] = () => held.promise;
    render(<ProjectApiFailures projectId="p" />);
    const dialog = await openDetail();
    const button = await within(dialog).findByRole("button", { name: "Mark completed" });
    await userEvent.click(button);
    expect(m.fetch).toHaveBeenCalledWith(DETAIL, expect.objectContaining({ method: "PATCH" }));
    expect(within(dialog).getByRole("button", { name: "Marking…" })).toBeDisabled();
    await userEvent.click(within(dialog).getByRole("button", { name: "Marking…" }));
    expect(m.fetch.mock.calls.filter(([, init]) => init?.method === "PATCH")).toHaveLength(1);
    await act(async () => held.resolve(ok(completion)));
    expect(await within(dialog).findByText("Deleted after 5 Dec 17:30")).toBeInTheDocument();
    expect(within(dialog).getByText("2 Dec 17:30")).toBeInTheDocument(); // Completed time, IST
    expect(within(dialog).queryByRole("button", { name: /Mark completed|Marking/ })).not.toBeInTheDocument();
    await waitFor(() => expect(listCalls).toBe(2));
    await userEvent.keyboard("{Escape}");
    expect(await screen.findByText("No open API failures.")).toBeInTheDocument();
  });

  it("keeps the failure open with a retryable error when completion fails", async () => {
    let listCalls = 0;
    routes[LIST] = () => { listCalls += 1; return ok(page([row("a")])); };
    routes[DETAIL] = () => ok(row("a"));
    routes[`PATCH ${DETAIL}`] = () => new Response("{}", { status: 500 });
    render(<ProjectApiFailures projectId="p" />);
    const dialog = await openDetail();
    await userEvent.click(await within(dialog).findByRole("button", { name: "Mark completed" }));
    expect(await within(dialog).findByText("Could not mark this failure completed. Try again.")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Mark completed" })).toBeEnabled();
    expect(within(dialog).queryByText(/Deleted after 5 Dec/)).not.toBeInTheDocument();
    expect(listCalls).toBe(1);
    routes[`PATCH ${DETAIL}`] = () => ok(completion);
    await userEvent.click(within(dialog).getByRole("button", { name: "Mark completed" }));
    expect(await within(dialog).findByText("Deleted after 5 Dec 17:30")).toBeInTheDocument();
  });

  it("refreshes the list when the failure has disappeared before completion", async () => {
    let listCalls = 0;
    routes[LIST] = () => { listCalls += 1; return ok(page(listCalls === 1 ? [row("a")] : [])); };
    routes[DETAIL] = () => ok(row("a"));
    routes[`PATCH ${DETAIL}`] = () => new Response("{}", { status: 404 });
    render(<ProjectApiFailures projectId="p" />);
    const dialog = await openDetail();
    await userEvent.click(await within(dialog).findByRole("button", { name: "Mark completed" }));
    expect(await within(dialog).findByText("This failure is no longer available.")).toBeInTheDocument();
    await waitFor(() => expect(listCalls).toBe(2));
  });

  it("refreshes the list when opening a row that no longer exists", async () => {
    let listCalls = 0;
    routes[LIST] = () => { listCalls += 1; return ok(page(listCalls === 1 ? [row("a")] : [])); };
    routes[DETAIL] = () => new Response("{}", { status: 404 });
    render(<ProjectApiFailures projectId="p" />);
    await openDetail();
    await waitFor(() => expect(listCalls).toBe(2));
  });

  it("offers no completion for an already completed failure", async () => {
    routes["/api/projects/p/api-failures?status=completed"] = () => ok(page([row("a", completion)]));
    routes[LIST] = () => ok(page([]));
    routes[DETAIL] = () => ok(row("a", completion));
    render(<ProjectApiFailures projectId="p" />);
    await userEvent.click(screen.getByRole("button", { name: "Completed" }));
    const dialog = await openDetail();
    expect(await within(dialog).findByText("Deleted after 5 Dec 17:30")).toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: "Mark completed" })).not.toBeInTheDocument();
  });
});

it("refreshes the list for the current filter when a completion finishes after the filter changed", async () => {
  routes[LIST] = () => ok(page([row("a", { route: "/open-row" })]));
  routes["/api/projects/p/api-failures?status=completed"] = () => ok(page([row("done", { route: "/done-row", completedAt: "2026-12-02T11:00:00.000Z" })]));
  routes["/api/projects/p/api-failures/a"] = () => ok(row("a", { route: "/open-row" }));
  const held = deferred();
  routes["PATCH /api/projects/p/api-failures/a"] = () => held.promise;
  render(<ProjectApiFailures projectId="p" />);
  await userEvent.click(await screen.findByRole("button", { name: /Open details/ }));
  await userEvent.click(await within(await screen.findByRole("dialog")).findByRole("button", { name: "Mark completed" }));
  await userEvent.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  await userEvent.click(screen.getByRole("button", { name: "Completed" }));
  await screen.findByText("POST /done-row");
  await act(async () => held.resolve(ok({ completedAt: "2026-12-02T12:00:00.000Z", expiresAt: "2026-12-05T12:00:00.000Z" })));
  await waitFor(() => expect(m.fetch.mock.calls.filter(([url]) => url === "/api/projects/p/api-failures?status=completed").length).toBe(2));
  expect(screen.getByRole("button", { name: "Completed" })).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByText("POST /done-row")).toBeInTheDocument();
  expect(screen.queryByText("POST /open-row")).not.toBeInTheDocument();
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});
