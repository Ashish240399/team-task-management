import { ENVIRONMENT_PATTERN, type FailureStatus } from "@/lib/api-failures";
import { authorizeFailureAccess, failureHandler, failureJson } from "@/server/api-failures/http";
import { InvalidFailureCursorError, listApiFailures } from "@/server/api-failures/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET ?environment=&status=open|completed&cursor= — one page of a project's visible failures. */
export function GET(request: Request, context: { params: Promise<{ projectId: string }> }) {
  return failureHandler(() => list(request, context));
}

async function list(request: Request, context: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await context.params;
  const access = await authorizeFailureAccess(projectId);
  if ("response" in access) return access.response;
  const query = new URL(request.url).searchParams;
  const status = query.get("status") ?? "open";
  const environment = query.get("environment");
  if ((status !== "open" && status !== "completed") || (environment !== null && !ENVIRONMENT_PATTERN.test(environment))) {
    return failureJson({ error: "Invalid filter." }, 400);
  }
  try {
    return failureJson(await listApiFailures(projectId, { status: status as FailureStatus, environment: environment ?? undefined, cursor: query.get("cursor") }));
  } catch (error) {
    if (error instanceof InvalidFailureCursorError) return failureJson({ error: "Invalid page cursor." }, 400);
    throw error;
  }
}
