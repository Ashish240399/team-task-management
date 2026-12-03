import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
const navigation = vi.hoisted(() => ({ refresh: vi.fn() }));
const secure = vi.hoisted(() => ({ generate: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => navigation }));
vi.mock("@/app/actions/users", () => ({ generatePasswordAction: secure.generate }));
vi.mock("@/app/actions/admin", () => ({ savePushSubscriptionAction: vi.fn(), deletePushSubscriptionAction: vi.fn() }));
import { AssistantView } from "./assistant-view";

const id = "123456789012345678901234";
const commandId = "7f68eb46-0cd6-4234-8699-5b935e5bc8f2";
const preview = { id: commandId, operation: "createProjectAction", title: "Create a project", revision: 1, status: "ready", fields: { name: "Demo", startDate: "2026-11-25", deadline: "2026-12-10" }, missing: [], display: [{ label: "name", value: "Demo" }, { label: "start date", value: "2026-11-25" }, { label: "end date", value: "2026-12-10" }], secretFields: [], secureInputs: [], expiresAt: "2026-11-25T00:00:00Z" };
const fetcher = vi.fn();
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
beforeEach(() => { vi.stubGlobal("fetch", fetcher); fetcher.mockReset(); navigation.refresh.mockClear(); fetcher.mockResolvedValue(json({ conversation: null })); });
afterEach(() => vi.unstubAllGlobals());
const view = () => render(<AssistantView availability={{ enabled: true }} adminName="Ashish" />);

it("explains setup and prevents provider requests while the assistant is unavailable", async () => {
  render(<AssistantView availability={{ enabled: false, reason: "Set up the server configuration." }} adminName="Ashish" />);
  expect(screen.getByText("Set up the server configuration.")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Send message" })).toBeDisabled();
  await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1));
  expect(fetcher.mock.calls[0][1]?.method).not.toBe("POST");
});
it("offers starter prompts and sends one with no client-created history", async () => {
  const user = userEvent.setup(); view();
  await waitFor(() => expect(screen.getByRole("textbox", { name: "Message the assistant" })).toBeEnabled());
  await user.click(screen.getByRole("button", { name: /Which projects need attention/i }));
  fetcher.mockResolvedValueOnce(json({ id, messages: [{ role: "user", text: "Which projects need attention?", handoffs: [] }, { role: "assistant", text: "Two projects are at risk.", handoffs: [] }] }));
  await user.click(screen.getByRole("button", { name: "Send message" }));
  expect(await screen.findByText("Two projects are at risk.")).toBeInTheDocument();
  expect(fetcher).toHaveBeenLastCalledWith("/api/admin-assistant", expect.objectContaining({ method: "POST", body: JSON.stringify({ message: "Which projects need attention?" }) }));
});
it("restores the owned chat, renders provider text safely and shows trusted form handoffs", async () => {
  fetcher.mockResolvedValueOnce(json({ conversation: { id, messages: [{ role: "assistant", text: "<script>alert(1)</script> https://evil.invalid", handoffs: [{ operation: "createProjectAction", title: "Create a project", href: "/projects?new=1", instructions: "Review the existing form. No change has been made." }] }] } }));
  const { container } = view();
  expect(await screen.findByText(/<script>/)).toBeInTheDocument();
  expect(container.querySelector("script")).toBeNull();
  expect(screen.queryByRole("link", { name: /evil/ })).not.toBeInTheDocument();
  expect(screen.getByRole("link", { name: /Create a project/ })).toHaveAttribute("href", "/projects?new=1");
  expect(screen.getByText(/No change has been made/)).toBeInTheDocument();
});
it("retains the draft on provider failure and allows an explicit retry", async () => {
  const user = userEvent.setup(); view();
  const input = screen.getByRole("textbox", { name: "Message the assistant" });
  await waitFor(() => expect(input).toBeEnabled());
  await user.type(input, "Show active projects");
  fetcher.mockResolvedValueOnce(json({ error: "Provider unavailable. Please try again." }, 502));
  await user.click(screen.getByRole("button", { name: "Send message" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Provider unavailable");
  expect(input).toHaveValue("Show active projects");
  expect(screen.getByRole("button", { name: "Send message" })).toBeEnabled();
});
it("prevents a duplicate submission while preparing a reply", async () => {
  view();
  const input = screen.getByRole("textbox", { name: "Message the assistant" });
  await waitFor(() => expect(input).toBeEnabled());
  fireEvent.change(input, { target: { value: "Hello" } });
  let finish!: (response: Response) => void;
  fetcher.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  fireEvent.click(screen.getByRole("button", { name: "Send message" }));
  expect(screen.getByRole("button", { name: "Send message" })).toBeDisabled();
  expect(screen.getByRole("status")).toHaveTextContent(/preparing/i);
  finish(json({ id, messages: [{ role: "assistant", text: "Hello there", handoffs: [] }] }));
  await screen.findByText("Hello there");
});
it("clears the server conversation before resetting the UI", async () => {
  fetcher.mockResolvedValueOnce(json({ conversation: { id, messages: [{ role: "assistant", text: "Previous reply", handoffs: [] }] } }));
  const user = userEvent.setup(); view();
  await screen.findByText("Previous reply");
  fetcher.mockResolvedValueOnce(json({ ok: true }));
  await user.click(screen.getByRole("button", { name: "Clear chat" }));
  await waitFor(() => expect(screen.queryByText("Previous reply")).not.toBeInTheDocument());
  expect(fetcher).toHaveBeenLastCalledWith("/api/admin-assistant", expect.objectContaining({ method: "DELETE", body: JSON.stringify({ conversationId: id }) }));
});
it("keeps transcript access and deletion available while chat is turned off", async () => {
  fetcher.mockResolvedValueOnce(json({ conversation: { id, messages: [{ role: "assistant", text: "Retained history", handoffs: [] }] } }));
  const user = userEvent.setup();
  render(<AssistantView availability={{ enabled: false, reason: "Chat is turned off." }} adminName="Ashish" />);
  await screen.findByText("Retained history");
  expect(screen.getByRole("button", { name: "Send message" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Clear chat" })).toBeEnabled();
  fetcher.mockResolvedValueOnce(json({ ok: true }));
  await user.click(screen.getByRole("button", { name: "Clear chat" }));
  await waitFor(() => expect(screen.queryByText("Retained history")).not.toBeInTheDocument());
});
it("can start a fresh chat after a conversation becomes unavailable", async () => {
  fetcher.mockResolvedValueOnce(json({ conversation: { id, messages: [{ role: "assistant", text: "Old conversation", handoffs: [] }] } }));
  const user = userEvent.setup(); view();
  await screen.findByText("Old conversation");
  await user.type(screen.getByRole("textbox", { name: "Message the assistant" }), "Hello");
  fetcher.mockResolvedValueOnce(json({ error: "This conversation is unavailable." }, 404));
  await user.click(screen.getByRole("button", { name: "Send message" }));
  await user.click(await screen.findByRole("button", { name: "Start new chat" }));
  expect(screen.queryByText("Old conversation")).not.toBeInTheDocument();
  fetcher.mockResolvedValueOnce(json({ id, messages: [{ role: "assistant", text: "New reply", handoffs: [] }] }));
  await user.click(screen.getByRole("button", { name: "Send message" }));
  await screen.findByText("New reply");
  expect(JSON.parse(fetcher.mock.calls.at(-1)![1].body)).toEqual({ message: "Hello" });
});
it("collects missing information and executes a reviewed action entirely in chat", async () => {
  const user = userEvent.setup(); view();
  const input = screen.getByRole("textbox", { name: "Message the assistant" });
  await waitFor(() => expect(input).toBeEnabled());
  await user.type(input, "Create a project named Demo");
  fetcher.mockResolvedValueOnce(json({ id, messages: [{ role: "assistant", text: "What are the start date and end date?", handoffs: [] }], command: { ...preview, status: "needs_input", missing: [{ field: "startDate", message: "Start date is required" }] } }));
  await user.click(screen.getByRole("button", { name: "Send message" }));
  await screen.findByText("What are the start date and end date?");
  expect(screen.queryByRole("button", { name: "Confirm action" })).not.toBeInTheDocument();
  await user.type(input, "Start November 25 and end December 10");
  fetcher.mockResolvedValueOnce(json({ id, messages: [{ role: "assistant", text: "Review the project below.", handoffs: [] }], command: preview }));
  await user.click(screen.getByRole("button", { name: "Send message" }));
  await screen.findByRole("button", { name: "Confirm action" });
  fetcher.mockResolvedValueOnce(json({ conversation: { id, messages: [{ role: "assistant", text: "Project created.", handoffs: [] }], command: { ...preview, status: "succeeded", result: { text: "Project created.", href: `/projects/${id}` } } } }));
  await user.click(screen.getByRole("button", { name: "Confirm action" }));
  expect(await screen.findByRole("link", { name: "Open result" })).toHaveAttribute("href", `/projects/${id}`);
  expect(screen.getByRole("log")).toContainElement(screen.getByRole("link", { name: "Open result" }));
  expect(screen.queryByRole("region", { name: "Command: Create a project" })).not.toBeInTheDocument();
  expect(fetcher).toHaveBeenLastCalledWith("/api/admin-assistant", expect.objectContaining({ method: "PATCH", body: JSON.stringify({ conversationId: id, commandId, revision: 1, decision: "confirm" }) }));
  expect(navigation.refresh).toHaveBeenCalledOnce();
  expect(screen.queryByText(/cannot make changes from chat/i)).not.toBeInTheDocument();
});
it("submits secure values only through confirmation and keeps the returned password outside history", async () => {
  const secureCommand = { ...preview, operation: "resetPasswordAction", title: "Reset a password", secretFields: ["password"], secureInputs: [{ name: "password", label: "Password", required: true }] };
  fetcher.mockResolvedValueOnce(json({ conversation: { id, messages: [], command: secureCommand } }));
  const user = userEvent.setup(); view();
  await user.type(await screen.findByLabelText("Password", { selector: "input" }), "private-input");
  fetcher.mockResolvedValueOnce(json({ conversation: { id, messages: [{ role: "assistant", text: "Password operation completed.", handoffs: [] }], command: { ...secureCommand, status: "succeeded" } }, sensitiveResult: "private-output" }));
  await user.click(screen.getByRole("button", { name: "Confirm action" }));
  const panel = await screen.findByRole("region", { name: "Private password result" });
  expect(panel).not.toHaveTextContent("private-output");
  await user.click(screen.getByRole("button", { name: "Reveal password" }));
  expect(panel).toHaveTextContent("private-output");
  expect(screen.getByRole("log", { name: "Conversation" })).not.toHaveTextContent(/private-input|private-output/);
  expect(fetcher.mock.calls.at(-1)![1].method).toBe("PATCH");
  expect(JSON.parse(fetcher.mock.calls.at(-1)![1].body).secretValues).toEqual({ password: "private-input" });
});
it("downloads an approved report directly in chat using only its owned command references", async () => {
  fetcher.mockResolvedValueOnce(json({ conversation: { id, messages: [], command: { ...preview, operation: "exportTimesheetCsv", title: "Download timesheet CSV", status: "awaiting_browser", browser: "csv" } } }));
  class DownloadURL extends URL { static createObjectURL = vi.fn(() => "blob:fixture"); static revokeObjectURL = vi.fn(); }
  vi.stubGlobal("URL", DownloadURL);
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  try {
    const user = userEvent.setup(); view();
    const button = await screen.findByRole("button", { name: /download.*csv/i });
    expect(button).toBeEnabled();
    fetcher.mockResolvedValueOnce(new Response("Date,Hours\n2026-11-24,8", { headers: { "content-type": "text/csv", "content-disposition": 'attachment; filename="timesheet.csv"' } }));
    await user.click(button);
    await waitFor(() => expect(click).toHaveBeenCalledOnce());
    expect(fetcher).toHaveBeenLastCalledWith(`/api/admin-assistant/report?conversationId=${id}&commandId=${commandId}`, expect.objectContaining({ credentials: "same-origin" }));
  } finally { click.mockRestore(); }
});

it.each(["succeeded", "cancelled"])("hides a restored %s action immediately while retaining its chat receipt", async status => {
  fetcher.mockResolvedValueOnce(json({ conversation: { id, messages: [{ role: "assistant", text: "Action finished.", handoffs: [] }], command: { ...preview, status, result: { text: "Action finished.", href: `/projects/${id}` } } } }));
  view();
  await waitFor(() => expect(screen.getByRole("textbox", { name: "Message the assistant" })).toBeEnabled());
  expect(screen.queryByRole("region", { name: "Command: Create a project" })).not.toBeInTheDocument();
  expect(screen.getByRole("log")).toHaveTextContent("Action finished.");
});

it("hides the command immediately after a typed confirmation", async () => {
  fetcher.mockResolvedValueOnce(json({ conversation: { id, messages: [], command: preview } }));
  const user = userEvent.setup(); view();
  const input = screen.getByRole("textbox", { name: "Message the assistant" });
  await waitFor(() => expect(input).toBeEnabled());
  await user.type(input, "confirm");
  fetcher.mockResolvedValueOnce(json({ id, messages: [{ role: "assistant", text: "Project created.", handoffs: [] }], command: { ...preview, status: "succeeded", result: { text: "Project created.", href: `/projects/${id}` } } }));
  await user.click(screen.getByRole("button", { name: "Send message" }));
  await screen.findByText("Project created.");
  expect(screen.queryByRole("region", { name: "Command: Create a project" })).not.toBeInTheDocument();
  expect(screen.getByRole("log")).toContainElement(screen.getByRole("link", { name: "Open result" }));
});

it("removes an approved browser action from the active panel on the next turn and after reload", async () => {
  const completed = { ...preview, status: "awaiting_browser", browser: "export", result: { text: "Project created.", href: `/projects/${id}` } };
  const completedMessages = [{ role: "assistant", text: "Project created.", handoffs: [] }];
  fetcher.mockResolvedValueOnce(json({ conversation: { id, messages: completedMessages, command: completed } }));
  const user = userEvent.setup();
  const first = view();
  expect(await screen.findByRole("region", { name: "Command: Create a project" })).toBeInTheDocument();
  const next = { id, command: completed, messages: [...completedMessages, { role: "user", text: "Create a task for this project", handoffs: [] }, { role: "assistant", text: "Who should work on it?", handoffs: [] }] };
  fetcher.mockResolvedValueOnce(json(next));
  await user.type(screen.getByRole("textbox", { name: "Message the assistant" }), "Create a task for this project");
  await user.click(screen.getByRole("button", { name: "Send message" }));
  await screen.findByText("Who should work on it?");
  expect(screen.queryByRole("region", { name: "Command: Create a project" })).not.toBeInTheDocument();
  expect(screen.getByRole("log")).toHaveTextContent("Project created.");
  first.unmount();
  fetcher.mockResolvedValueOnce(json({ conversation: next }));
  view();
  await screen.findByText("Who should work on it?");
  expect(screen.queryByRole("region", { name: "Command: Create a project" })).not.toBeInTheDocument();
});

it("keeps an unresolved outcome visible after another reply", async () => {
  fetcher.mockResolvedValueOnce(json({ conversation: { id, messages: [{ role: "assistant", text: "Check the project before trying again.", handoffs: [] }], command: { ...preview, status: "unknown", result: { text: "Outcome uncertain." } } } }));
  view();
  expect(await screen.findByRole("region", { name: "Command: Create a project" })).toBeInTheDocument();
});

it("greets the authenticated admin by their full display name", async () => {
  render(<AssistantView availability={{ enabled: true }} adminName="Team Lead" />);
  expect(await screen.findByRole("heading", { name: "What can I help with, Team Lead?" })).toBeInTheDocument();
});

it("keeps a generated password out of conversation requests and submits it only in secure confirmation", async () => {
  secure.generate.mockResolvedValueOnce({ ok: true, data: "generated-private-123" });
  const command = { ...preview, operation: "createUserAction", title: "Add teammate", secretFields: ["password"], secureInputs: [{ name: "password", label: "Password", required: true }] };
  fetcher.mockResolvedValueOnce(json({ conversation: { id, messages: [], command } }));
  const user = userEvent.setup(); view();
  await user.click(await screen.findByRole("button", { name: "Generate password" }));
  await waitFor(() => expect(screen.getByLabelText("Password")).toHaveValue("generated-private-123"));
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(screen.getByRole("log")).not.toHaveTextContent("generated-private-123");
  fetcher.mockResolvedValueOnce(json({ conversation: { id, messages: [{ role: "assistant", text: "Teammate added.", handoffs: [] }], command: { ...command, status: "succeeded" } } }));
  await user.click(screen.getByRole("button", { name: "Confirm action" }));
  await screen.findByText("Teammate added.");
  expect(fetcher.mock.calls.at(-1)![1].method).toBe("PATCH");
  expect(JSON.parse(fetcher.mock.calls.at(-1)![1].body).secretValues).toEqual({ password: "generated-private-123" });
  expect(screen.getByRole("log")).not.toHaveTextContent("generated-private-123");
});

it("sends a status attachment and the chosen project from the composer", async () => {
  const user = userEvent.setup();
  render(<AssistantView availability={{ enabled: true }} adminName="Admin" projects={[{ id, name: "Payments" }]} />);
  const fileInput = screen.getByLabelText("Attach an Excel, PDF or Markdown file");
  await waitFor(() => expect(fileInput).toBeEnabled());
  const file = new File(["Checkout: frontend done"], "progress.md", { type: "text/markdown" });
  await user.upload(fileInput, file);
  expect(screen.getByLabelText("Project")).toHaveValue(id);
  fetcher.mockResolvedValueOnce(json({ id, messages: [{ role: "assistant", text: "Review Checkout", handoffs: [] }] }));
  await user.click(screen.getByRole("button", { name: "Send message" }));
  expect(await screen.findByText("Review Checkout")).toBeInTheDocument();
  const body = fetcher.mock.lastCall?.[1].body as FormData;
  expect(body.get("projectId")).toBe(id);
  expect(body.get("mode")).toBe("statuses");
  expect((body.get("file") as File).name).toBe("progress.md");
  expect(screen.queryByText("progress.md")).not.toBeInTheDocument();
});
