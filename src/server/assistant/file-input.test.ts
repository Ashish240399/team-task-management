// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { analyzeFile, readFileRequest } from "./file-input";
import { FILE_BYTES } from "@/lib/assistant/status-file";

function request(name: string, bytes: Uint8Array) {
  const form = new FormData();
  form.set("file", new File([new Uint8Array(bytes)], name));
  form.set("mode", "statuses");
  form.set("message", "Update these statuses.");
  form.set("projectId", "abcdefabcdefabcdefabcdef");
  return new Request("https://team.invalid/api/admin-assistant", { method: "POST", body: form });
}
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

it.each([
  ["report.md", Buffer.from("Checkout: UI finished, API pending.")],
  ["report.pdf", Buffer.from("%PDF-1.7")],
  ["report.xls", Buffer.from("d0cf11e0a1b11ae1", "hex")],
  ["report.xlsx", Buffer.from("504b0304", "hex")],
])("sends %s through the Responses adapter and reads structured findings", async (name, bytes) => {
  vi.stubEnv("ADMIN_ASSISTANT_ENABLED", "true");
  vi.stubEnv("OPENAI_API_KEY", "test-key");
  vi.stubEnv("OPENAI_MODEL", "");
  const file = await readFileRequest(request(name, bytes));
  const result = { summary: "One update", overflow: false, findings: [{ title: "Checkout", status: "partial", evidence: "UI finished, API pending." }] };
  let payload;
  vi.stubGlobal("fetch", vi.fn(async (_url, init) => {
    payload = JSON.parse(init.body);
    return Response.json({ id: "resp_fixture", object: "response", created_at: 1, model: "gpt-6.2-astra", status: "completed",
      output: [{ type: "message", id: "msg_fixture", role: "assistant", status: "completed", content: [{ type: "output_text", annotations: [], text: JSON.stringify(result) }] }],
    });
  }));
  expect(await analyzeFile(file, AbortSignal.timeout(5000))).toEqual({ summary: result.summary, findings: result.findings });
  const attachment = name.endsWith(".md") ? { type: "input_text", text: bytes.toString() } :
    { type: "input_file", filename: name, file_data: `data:${file.mime};base64,${bytes.toString("base64")}` };
  expect(payload).toMatchObject({ store: false, model: "gpt-6.2-astra", input: expect.arrayContaining([expect.objectContaining({ role: "user", content: expect.arrayContaining([attachment]) })]) });
});
it("rejects oversized, unsupported and mislabeled attachments", async () => {
  await expect(readFileRequest(request("a.md", Buffer.alloc(FILE_BYTES + 1)))).rejects.toMatchObject({ status: 413 });
  await expect(readFileRequest(request("a.exe", Buffer.from("test")))).rejects.toMatchObject({ status: 415 });
  await expect(readFileRequest(request("a.pdf", Buffer.from("test")))).rejects.toMatchObject({ status: 422 });
});
