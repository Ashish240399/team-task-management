import { getCurrentUser } from "@/server/auth";
import { loadSprintExport, SprintExportError } from "@/server/sprint-export-data";
import { buildSprintWorkbook, sprintExportFilename } from "@/server/sprint-export-workbook";
import { canViewAll } from "@/lib/domain/permissions";
import { sessionUnauthorized } from "@/lib/session-response";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };

export async function GET(_request: Request, context: { params: Promise<{ projectId: string; sprintId: string }> }) {
  const user = await getCurrentUser();
  if (!user) return sessionUnauthorized();
  if (!canViewAll(user)) return Response.json({ error: "Only Admins and Product Managers can download sprint reports." }, { status: 403, headers });
  try {
    const { projectId, sprintId } = await context.params;
    const input = await loadSprintExport(user, projectId, sprintId);
    const bytes = await buildSprintWorkbook(input);
    const filename = sprintExportFilename(input.project.code, input.sprint.name);
    return new Response(new Uint8Array(bytes), { headers: { ...headers, "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="${filename}"` } });
  } catch (error) {
    if (error instanceof SprintExportError) return Response.json({ error: error.message }, { status: error.status, headers });
    console.error("Sprint export failed", error);
    return Response.json({ error: "Could not prepare the sprint report. Please try again." }, { status: 500, headers });
  }
}
