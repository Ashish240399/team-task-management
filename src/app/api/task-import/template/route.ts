import { z } from "zod";
import { assistantIdentity, verifyAssistantIdentity } from "@/server/assistant/identity";
import { importTemplateReferences } from "@/server/task-import/context";
import { buildTaskTemplate } from "@/server/task-import/workbook";
import { importHeaders, importResponse } from "@/server/task-import/http";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const query = z.object({ projectId: z.string().regex(/^[a-f\d]{24}$/i) }).strict();
export async function GET(request: Request) {
  return importResponse(async () => {
    const identity = await assistantIdentity();
    const { projectId } = query.parse(Object.fromEntries(new URL(request.url).searchParams));
    const bytes = await buildTaskTemplate(await importTemplateReferences(projectId));
    await verifyAssistantIdentity(identity);
    return new Response(new Uint8Array(bytes), { headers: { ...importHeaders, "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "content-disposition": 'attachment; filename="teamtrack-task-template.xlsx"' } });
  });
}
