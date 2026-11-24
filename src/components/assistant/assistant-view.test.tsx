import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AssistantView } from "./assistant-view";

const id = "123456789012345678901234";
const fetcher = vi.fn();
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
beforeEach(() => { vi.stubGlobal("fetch", fetcher); fetcher.mockReset(); fetcher.mockResolvedValue(json({ conversation: null })); });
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
