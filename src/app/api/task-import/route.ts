import { z } from "zod";
import { TASK_IMPORT_MAX_BYTES } from "@/lib/task-import";
import { taskImportService } from "@/server/task-import/runtime";
import { parseTaskWorkbook } from "@/server/task-import/workbook";
import { ImportError } from "@/server/task-import/service";
import { assertImportOrigin, importJson, importResponse, readImportBody } from "@/server/task-import/http";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
const recordId = z.string().regex(/^[a-f\d]{24}$/i);
const uploadSchema = z.object({ projectId: recordId, conversationId: recordId.optional(), commandId: z.string().uuid().optional() }).strict().refine(value => Boolean(value.conversationId) === Boolean(value.commandId));
const decisionSchema = z.object({ draftId: z.string().uuid(), decision: z.enum(["confirm", "cancel"]) }).strict();

export async function POST(request: Request) {
  return importResponse(async () => {
    assertImportOrigin(request);
    const service = await taskImportService();
    const contentType = request.headers.get("content-type") ?? "";
    if (!contentType.toLowerCase().startsWith("multipart/form-data;")) throw new ImportError("Upload an XLSX file using the import form.", 415);
    const bytes = await readImportBody(request, TASK_IMPORT_MAX_BYTES + 32768);
    const form = await new Response(new Uint8Array(bytes), { headers: { "content-type": contentType } }).formData();
    const fields: Record<string, FormDataEntryValue> = {};
    for (const [name, value] of form.entries()) {
      if (form.getAll(name).length !== 1) throw new ImportError("Send each import field only once.");
      if (name !== "file") fields[name] = value;
    }
    const input = uploadSchema.parse(fields); const file = form.get("file");
    if (!(file instanceof Blob) || !("name" in file) || typeof file.name !== "string" || !/\.xlsx$/i.test(file.name)) throw new ImportError("Choose an .xlsx workbook saved from the task template.");
    if (file.size > TASK_IMPORT_MAX_BYTES) throw new ImportError("The XLSX file must be at most 2 MiB.", 413);
    // File bytes live only in this request. Persist only the parser's normalized task rows.
    const rows = await parseTaskWorkbook(Buffer.from(await file.arrayBuffer()));
    const assistant = input.conversationId && input.commandId ? { conversationId: input.conversationId, commandId: input.commandId } : undefined;
    return importJson({ preview: await service.preview(input.projectId, rows, assistant) });
  });
}
export async function PATCH(request: Request) {
  return importResponse(async () => {
    assertImportOrigin(request); const service = await taskImportService();
    if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) throw new ImportError("Send a JSON import decision.", 415);
    const { draftId, decision } = decisionSchema.parse(JSON.parse((await readImportBody(request, 4096)).toString("utf8")));
    if (decision === "cancel") { await service.cancel(draftId); return importJson({ cancelled: true }); }
    return importJson({ receipt: await service.confirm(draftId) });
  });
}
